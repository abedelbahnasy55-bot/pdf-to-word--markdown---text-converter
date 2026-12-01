import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import {
  EditorialMarkdownRenderer,
  splitMarkdownWithPoetryBlocks,
} from '../src/components/EditorialMarkdownRenderer';

describe('EditorialMarkdownRenderer & Arabic Poetry Splitter', () => {
  it('splits contiguous Arabic two-hemistich poetry couplets (*** / ◈ / tab / wide-spaces) cleanly out of CommonMark', () => {
    const md = [
      'قال الشاعر:',
      'قِفَا نَبْكِ مِنْ ذِكْرَى حَبِيبٍ وَمَنْزِلِ   ***   بِسِقْطِ اللِّوَى بَيْنَ الدَّخُولِ فَحَوْمَلِ',
      '**وَلَيْلٍ كَمَوْجِ البَحْرِ أَرْخَى سُدُولَهُ   ***   عَلَيَّ بِأَنْوَاعِ الهُمُومِ لِيَبْتَلِي**',
      'ألا أيها الليل الطويل ألا انجلِ   ◈   بصبح وما الإصباح منك بأمثلِ',
      '',
      'شرح الأبيات: يصف الشاعر طول الليل.',
    ].join('\n');

    const blocks = splitMarkdownWithPoetryBlocks(md);
    expect(blocks.map((b) => b.type)).toEqual(['markdown', 'poetry', 'markdown']);

    const poetryBlock = blocks[1];
    if (poetryBlock.type !== 'poetry') throw new Error('Expected poetry block');
    expect(poetryBlock.rows).toHaveLength(3);
    expect(poetryBlock.rows[0].right).toBe('قِفَا نَبْكِ مِنْ ذِكْرَى حَبِيبٍ وَمَنْزِلِ');
    expect(poetryBlock.rows[0].left).toBe('بِسِقْطِ اللِّوَى بَيْنَ الدَّخُولِ فَحَوْمَلِ');
    expect(poetryBlock.rows[1].right).toBe('**وَلَيْلٍ كَمَوْجِ البَحْرِ أَرْخَى سُدُولَهُ**');
    expect(poetryBlock.rows[1].left).toBe('**عَلَيَّ بِأَنْوَاعِ الهُمُومِ لِيَبْتَلِي**');
    expect(poetryBlock.rows[2].divider).toBe('◈');
  });

  it('does not corrupt adjacent *** poetry couplets into <em>/<strong> or strip <u> underlines inside hemistichs', () => {
    const md = [
      'أعرب ما تحته خط:',
      'إذا غامرت في <u>شرف</u> مروم   ***   فلا تقنع بما دون النجوم',
      'فطعم الموت في <u>أمر</u> حقير   ***   كطعم الموت في أمر عظيم',
    ].join('\n');

    const html = renderToStaticMarkup(
      React.createElement(EditorialMarkdownRenderer, { markdown: md, isRtl: true })
    );

    expect(html).toContain('data-poetry-block="true"');
    expect(html).not.toContain('<em>');
    expect(html).toContain('<u class="underline decoration-2 underline-offset-4');
    expect(html).toContain('dark:decoration-slate-100');
    expect(html).toContain('>شرف</u>');
    expect(html).toContain('>أمر</u>');
  });

  it('ignores *** patterns inside fenced code blocks and renders RTL tables with dir="rtl" and start alignment', () => {
    const md = [
      '```txt',
      'سطر عربي   ***   سطر آخر داخل كود',
      '```',
      '',
      '| الكلمة | الإعراب |',
      '| --- | --- |',
      '| <u>الطالب</u> | فاعل مرفوع |',
    ].join('\n');

    const blocks = splitMarkdownWithPoetryBlocks(md);
    expect(blocks.every((b) => b.type === 'markdown')).toBe(true);

    const html = renderToStaticMarkup(
      React.createElement(EditorialMarkdownRenderer, { markdown: md, isRtl: true })
    );
    expect(html).toContain('<table dir="rtl"');
    expect(html).toContain('text-align:start');
    expect(html).toContain('>الطالب</u>');
  });
});
