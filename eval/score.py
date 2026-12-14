#!/usr/bin/env python3
"""
번역 결과(JSONL)를 채점해 보고서(report.md)와 요약(summary.json)을 만든다.

  python eval/score.py results/*.jsonl --out eval/results/latest [--baseline old/summary.json]

점수
- chrF (sacrebleu, 문자 6-gram, β=2): 참조 번역과 글자 단위로 얼마나 겹치는지. 0~100.
- 핵심어 적중률: 테스트셋 keys 열에 적은 '꼭 들어가야 할 낱말'이 번역에 들어갔는지.
  (예: ja=アレルギー;ja=エビ/海老 → 두 묶음 모두, 묶음 안에서는 / 로 나눈 것 중 하나만 있으면 적중)
- 오류 유형: 아래 CHECKS 의 규칙으로 자동 분류한다. 사람이 보는 판단을 대신하지는 않으므로
  최종 판단은 report.md 의 '가장 나쁜 문항' 목록을 직접 읽고 한다.
"""
import argparse
import glob
import json
import os
import re
import unicodedata
from collections import Counter, defaultdict

from sacrebleu.metrics import CHRF

CHRF_M = CHRF()  # char_order=6, word_order=0, beta=2

HANGUL = re.compile(r'[\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]')
KANA_KANJI = re.compile(r'[\u3040-\u30FF\u3400-\u9FFF\uF900-\uFAFF]')
LATIN = re.compile(r'[A-Za-z\uFF21-\uFF3A\uFF41-\uFF5A]')
META = re.compile(r'(translation|translated|번역[:：]|翻訳[:：]|note[:：]|\(note|원문|source[:：]|<think>)', re.I)
JA_POLITE = re.compile(r'(です|ます|ません|ました|ください|でしょう|ございま|ましょう|でした|ませ)')
KO_POLITE = re.compile(r'(요|니다|니까|세요|십시오|시오|죠)[\s.!?~…]*$|요[.!?,]|니다[.!?,]')

CATEGORY_KO = {
    'missing_key': '핵심어 누락·오역',
    'script_leak': '다른 언어 문자 섞임',
    'latin_leak': '영어(로마자) 섞임',
    'number': '숫자·시간·금액 틀림',
    'omission': '내용 빠짐 (너무 짧음)',
    'addition': '없는 말 덧붙임 (너무 김)',
    'meta': '설명·지시문 누출',
    'untranslated': '번역 안 됨 (원문 그대로)',
    'register': '존댓말 수준 틀림',
    'question_lost': '질문이 평서문으로 바뀜',
    'empty': '빈 출력',
}


def norm(s: str) -> str:
    return re.sub(r'\s+', '', unicodedata.normalize('NFKC', s or ''))


def digits(s: str):
    return re.findall(r'\d+', unicodedata.normalize('NFKC', s or '').replace(',', ''))


def load_keys(keys: str, lang: str):
    groups = []
    for part in (keys or '').split(';'):
        part = part.strip()
        if not part or '=' not in part:
            continue
        l, alts = part.split('=', 1)
        if l.strip() == lang:
            groups.append([norm(a) for a in alts.split('/') if a.strip()])
    return groups


def char_sim(a: str, b: str) -> float:
    def bg(t):
        t = re.sub(r'[\s.,!?。、！？]', '', t)
        return {t[i:i + 2] for i in range(len(t) - 1)} or ({t} if t else set())
    A, B = bg(a), bg(b)
    if not A or not B:
        return 0.0
    return 2 * len(A & B) / (len(A) + len(B))


def checks(rec, keys_raw):
    """한 문항의 오류 유형 목록과 핵심어 적중 수를 돌려준다."""
    out, src, ref, to, frm = rec['out'], rec['src'], rec['ref'], rec['to'], rec['from']
    errs = []
    if not out.strip():
        return ['empty'], 0, len(load_keys(keys_raw, to))
    if to == 'ko' and KANA_KANJI.search(out):
        errs.append('script_leak')
    if to == 'ja' and HANGUL.search(out):
        errs.append('script_leak')
    if LATIN.search(out) and not LATIN.search(ref) and not LATIN.search(src):
        errs.append('latin_leak')
    ref_d, out_d = Counter(digits(ref)), Counter(digits(out))
    if ref_d and any(out_d[d] < c for d, c in ref_d.items()):
        errs.append('number')
    ratio = len(norm(out)) / max(1, len(norm(ref)))
    if ratio < 0.5:
        errs.append('omission')
    elif ratio > 2.0:
        errs.append('addition')
    if META.search(out) and not META.search(src) or ('\n' in out.strip() and '\n' not in src.strip()):
        errs.append('meta')
    if norm(out) == norm(src) or (frm != to and char_sim(out, src) > 0.8):
        errs.append('untranslated')
    if to == 'ja' and JA_POLITE.search(ref) and not JA_POLITE.search(out):
        errs.append('register')
    if to == 'ko' and KO_POLITE.search(ref.strip()) and not KO_POLITE.search(out.strip()) and not re.search(r'요|니다|세요', out):
        errs.append('register')
    if re.search(r'[?？]\s*$', src.strip()) and not re.search(r'[?？]|か[。.]?\s*$|까', out):
        errs.append('question_lost')
    groups = load_keys(keys_raw, to)
    n = norm(out)
    hit = sum(1 for g in groups if any(a in n for a in g))
    if groups and hit < len(groups):
        errs.append('missing_key')
    return errs, hit, len(groups)


def corpus_chrf(hyps, refs):
    if not hyps:
        return None
    return round(CHRF_M.corpus_score(hyps, [refs]).score, 1)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('results', nargs='+')
    ap.add_argument('--tsv', default=os.path.join(os.path.dirname(__file__), 'testset', 'travel.tsv'))
    ap.add_argument('--out', default='eval/results/latest')
    ap.add_argument('--baseline', help='비교할 이전 summary.json')
    ap.add_argument('--title', default='')
    a = ap.parse_args()

    items = {}
    with open(a.tsv, encoding='utf-8') as f:
        cols = f.readline().rstrip('\n').split('\t')
        for line in f:
            v = line.rstrip('\n').split('\t')
            it = dict(zip(cols, v + [''] * (len(cols) - len(v))))
            items[it['id']] = it

    recs = []
    for pat in a.results:
        for fn in glob.glob(pat):
            with open(fn, encoding='utf-8') as f:
                recs += [json.loads(l) for l in f if l.strip()]
    # 같은 문항이 여러 번 있으면 마지막 것만
    recs = list({(r['id'], r['from'], r['to']): r for r in recs}.values())
    recs.sort(key=lambda r: (r['from'], r['to'], r['id']))

    for r in recs:
        keys = items.get(r['id'], {}).get('keys', '')
        for stage in ('first', 'final'):
            rr = dict(r, out=r[stage])
            errs, hit, tot = checks(rr, keys)
            r[f'{stage}_errs'], r[f'{stage}_hit'], r[f'{stage}_keys'] = errs, hit, tot
            r[f'{stage}_chrf'] = round(CHRF_M.sentence_score(r[stage], [r['ref']]).score, 1)

    def group_stats(rs, stage='final'):
        if not rs:
            return None
        keys_tot = sum(r[f'{stage}_keys'] for r in rs)
        err_items = sum(1 for r in rs if r[f'{stage}_errs'])
        return {
            'n': len(rs),
            'chrf': corpus_chrf([r[stage] for r in rs], [r['ref'] for r in rs]),
            'key_acc': round(100 * sum(r[f'{stage}_hit'] for r in rs) / keys_tot, 1) if keys_tot else None,
            'clean_rate': round(100 * (len(rs) - err_items) / len(rs), 1),
            'errors': dict(Counter(e for r in rs for e in r[f'{stage}_errs']).most_common()),
        }

    dirs = sorted({(r['from'], r['to']) for r in recs})
    summary = {'title': a.title, 'n': len(recs), 'groups': {}}
    for d in dirs:
        dk = f'{d[0]}-{d[1]}'
        rs = [r for r in recs if (r['from'], r['to']) == d]
        g = summary['groups'][dk] = {
            'all': group_stats(rs),
            'first_all': group_stats(rs, 'first'),
            'natural': group_stats([r for r in rs if r['origin'] == d[0]]),
            'dev': group_stats([r for r in rs if r['split'] == 'dev']),
            'test': group_stats([r for r in rs if r['split'] == 'test']),
            'revised_rate': round(100 * sum(r['revised'] for r in rs) / len(rs), 1),
            'avg_ms': round(sum(r['firstMs'] for r in rs) / len(rs)),
            'avg_refine_ms': round(sum(r['refineMs'] for r in rs) / len(rs)),
        }
        for lv in (1, 2, 3):
            g[f'L{lv}'] = group_stats([r for r in rs if r['level'] == lv])

    base = None
    if a.baseline and os.path.exists(a.baseline):
        base = json.load(open(a.baseline, encoding='utf-8'))

    def delta(dk, key, field):
        try:
            b = base['groups'][dk][key][field]
            c = summary['groups'][dk][key][field]
            return f' ({c - b:+.1f})' if b is not None and c is not None else ''
        except (TypeError, KeyError):
            return ''

    L = []
    L.append(f"# 여행 상황 번역 평가{(' — ' + a.title) if a.title else ''}\n")
    L.append(f'문항 {len(recs)}개 (방향별 결과). 점수는 앱이 최종으로 보여 주는 번역(역번역 검증 후) 기준. '
             'chrF는 참조 번역과의 글자 겹침(0~100), 핵심어는 꼭 들어가야 할 낱말 적중률, '
             '무오류는 자동 검사에서 문제가 하나도 안 걸린 문항 비율.\n')
    if base:
        L.append(f"괄호 안은 기준 결과({base.get('title') or 'baseline'}) 대비 변화.\n")
    L.append('| 방향 | 수준 | 문항 | chrF | 핵심어 % | 무오류 % |')
    L.append('|---|---|---|---|---|---|')
    names = {'L1': '초급', 'L2': '중급', 'L3': '고급', 'all': '전체', 'natural': '실제 쓰임 방향만', 'dev': '개발용(dev)', 'test': '보류용(test)'}
    for dk, g in summary['groups'].items():
        for key in ('L1', 'L2', 'L3', 'all', 'natural', 'dev', 'test'):
            s = g.get(key)
            if not s:
                continue
            L.append(f"| {dk} | {names[key]} | {s['n']} | {s['chrf']}{delta(dk, key, 'chrf')} | "
                     f"{s['key_acc']}{delta(dk, key, 'key_acc')} | {s['clean_rate']}{delta(dk, key, 'clean_rate')} |")
    L.append('')
    L.append('| 방향 | 첫 번역 chrF | 최종 chrF | 재번역으로 바뀐 비율 | 첫 번역 평균 ms | 검증 평균 ms |')
    L.append('|---|---|---|---|---|---|')
    for dk, g in summary['groups'].items():
        L.append(f"| {dk} | {g['first_all']['chrf']} | {g['all']['chrf']} | {g['revised_rate']}% | {g['avg_ms']} | {g['avg_refine_ms']} |")
    L.append('\n(시간은 평가 기기 CPU 기준이라 휴대폰과 다르다. 품질 비교용으로만 본다.)\n')

    L.append('## 오류 유형 (자동 분류, 최종 번역 기준)\n')
    L.append('| 유형 | ' + ' | '.join(summary['groups']) + ' |')
    L.append('|---|' + '---|' * len(summary['groups']))
    cats = Counter()
    for g in summary['groups'].values():
        cats.update(g['all']['errors'])
    for c, _ in cats.most_common():
        L.append(f'| {CATEGORY_KO.get(c, c)} | ' + ' | '.join(str(g['all']['errors'].get(c, 0)) for g in summary['groups'].values()) + ' |')
    L.append('')

    for dk in summary['groups']:
        rs = [r for r in recs if f"{r['from']}-{r['to']}" == dk]
        worst = sorted(rs, key=lambda r: (len(r['final_errs']) == 0, r['final_chrf']))[:25]
        L.append(f'## {dk}: 가장 나쁜 문항 25개\n')
        L.append('| id | 원문 | 참조 | 앱 번역 | chrF | 문제 |')
        L.append('|---|---|---|---|---|---|')
        for r in worst:
            esc = lambda s: (s or '').replace('|', '\\|').replace('\n', ' ⏎ ')
            L.append(f"| {r['id']} | {esc(r['src'])} | {esc(r['ref'])} | {esc(r['final'])} | {r['final_chrf']} | "
                     f"{', '.join(CATEGORY_KO.get(e, e) for e in r['final_errs'])} |")
        L.append('')

    os.makedirs(a.out, exist_ok=True)
    with open(os.path.join(a.out, 'report.md'), 'w', encoding='utf-8') as f:
        f.write('\n'.join(L))
    with open(os.path.join(a.out, 'summary.json'), 'w', encoding='utf-8') as f:
        json.dump(summary, f, ensure_ascii=False, indent=1)
    with open(os.path.join(a.out, 'scored.jsonl'), 'w', encoding='utf-8') as f:
        for r in recs:
            f.write(json.dumps(r, ensure_ascii=False) + '\n')
    print('\n'.join(L[:40]))


if __name__ == '__main__':
    main()
