import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

import { getDistractorChars } from '../js/vocab-distractors.js';

const BANNED_OLD_LESSONS = ['走月亮', '呼风唤雨的世纪', '蝴蝶的家', '梅兰芳蓄须', '西门豹治邺', '故事二则'];
const REQUIRED_NEW_LESSONS = ['繁星', '方帽子店', '田忌赛马', '长城', '颐和园', '秦兵马俑', '王戎不取道旁李'];
const EXPECTED_VOCAB_COUNTS = [53, 58, 49, 55, 55, 50, 56, 44];

const units = [];
for (let n = 1; n <= 8; n += 1) {
  const fileUrl = pathToFileURL(path.join(rootDir, 'js', 'data', `unit${n}.js`)).href;
  const mod = await import(fileUrl);
  const u = mod.default;
  assert.ok(u, `unit${n}.js 缺少 default 导出`);
  assert.equal(u.id, `unit${n}`, `unit${n}.js id 错误`);
  assert.equal(u.number, n, `unit${n}.js number 错误`);

  // 第 1 关：5 个显微镜易错字 + 强制程序判题 verify 字段
  assert.equal(u.stage1Chars.length, 5, `unit${n} stage1Chars 应为 5 个字`);
  for (const ch of u.stage1Chars) {
    assert.ok(ch.char && ch.char.length === 1, `unit${n} 生字无效: ${ch.char}`);
    assert.ok(ch.pinyin && ch.word && ch.clue && ch.trapTitle && ch.trapDetail && ch.mnemonic, `unit${n} 字 ${ch.char} 缺字段`);
    assert.ok(ch.verify && ch.verify.question && Array.isArray(ch.verify.options) && ch.verify.options.length >= 3, `unit${n} 字 ${ch.char} 缺少 verify 判题数据`);
    assert.ok(ch.verify.options.includes(ch.verify.answer), `unit${n} 字 ${ch.char} verify.options 未包含答案`);
    assert.ok(ch.verify.wrongHint, `unit${n} 字 ${ch.char} 缺少 verify.wrongHint`);
    assert.equal(new Set(ch.verify.options).size, ch.verify.options.length, `unit${n} 字 ${ch.char} verify.options 存在重复项`);
  }

  // 第 2 关：4 道排雷题（2 spot_error + 2 fill_key）
  assert.equal(u.stage2Items.length, 4, `unit${n} stage2Items 应为 4 题`);
  const spotCount = u.stage2Items.filter((i) => i.type === 'spot_error').length;
  const fillCount = u.stage2Items.filter((i) => i.type === 'fill_key').length;
  assert.equal(spotCount, 2, `unit${n} spot_error 应为 2 题`);
  assert.equal(fillCount, 2, `unit${n} fill_key 应为 2 题`);
  for (const item of u.stage2Items) {
    if (item.type === 'spot_error') {
      assert.ok(item.wrongChar !== item.rightChar, `unit${n} wrongChar 不能等于 rightChar: ${item.source}`);
      assert.ok(item.flawedText.includes(item.wrongChar), `unit${n} flawedText 未包含错字 ${item.wrongChar}`);
      assert.ok(item.fixOptions.includes(item.rightChar), `unit${n} fixOptions 未包含正字 ${item.rightChar}`);
      const occ = Array.from(item.flawedText).filter((c) => c === item.wrongChar).length;
      if (occ > 1) {
        assert.equal(typeof item.wrongIndex, 'number', `unit${n} 错字 ${item.wrongChar} 在句中出现 ${occ} 次，必须指定 wrongIndex`);
      }
      assert.equal(new Set(item.fixOptions).size, item.fixOptions.length, `unit${n} fixOptions 存在重复项`);
    } else {
      assert.ok(item.template.includes('____'), `unit${n} fill_key 缺少 ____ 占位符`);
      assert.ok(item.options.includes(item.answer), `unit${n} options 未包含答案 ${item.answer}`);
      assert.equal(new Set(item.options).size, item.options.length, `unit${n} options 存在重复项`);
    }
  }

  // 第 3 关（必须由程序出题判定）
  assert.ok(u.stage3SelfCheck.checkpoints.length >= 3, `unit${n} checkpoints 至少 3 条`);
  assert.ok(u.stage3SelfCheck.prompt && u.stage3SelfCheck.sampleSummary, `unit${n} stage3 缺字段`);
  for (const cp of u.stage3SelfCheck.checkpoints) {
    assert.ok(cp.quizPrompt && Array.isArray(cp.options) && cp.options.length >= 3, `unit${n} checkpoint ${cp.id} 缺少 quizPrompt/options`);
    assert.ok(cp.options.includes(cp.answer), `unit${n} checkpoint ${cp.id} options 未包含答案`);
    assert.ok(cp.wrongHint, `unit${n} checkpoint ${cp.id} 缺少 wrongHint`);
    assert.equal(new Set(cp.options).size, cp.options.length, `unit${n} checkpoint ${cp.id} options 存在重复项`);
  }

  // 第 4 关
  assert.equal(u.stage4Cases.length, 2, `unit${n} stage4Cases 应为 2 题`);
  for (const c of u.stage4Cases) {
    assert.equal(c.flawOptions.length, 4, `unit${n} flawOptions 应为 4 项`);
    assert.equal(c.correctIndices.length, 2, `unit${n} correctIndices 应为 2 项`);
    assert.ok(c.orderedTiles.length >= 3, `unit${n} orderedTiles 至少 3 块`);
  }

  // 完整词表校验（源自用户上传的 11 页 PDF，精确核对词数与干扰字）
  assert.ok(Array.isArray(u.vocabList), `unit${n} 缺少 vocabList`);
  assert.equal(u.vocabList.length, EXPECTED_VOCAB_COUNTS[n - 1], `unit${n} vocabList 词数不符`);
  const seenW = new Set();
  for (const item of u.vocabList) {
    assert.ok(item.w && item.p, `unit${n} vocabList 含空项: ${JSON.stringify(item)}`);
    assert.ok(!/\s/.test(item.w), `unit${n} 词语不应包含空白: ${item.w}`);
    assert.ok(!seenW.has(item.w), `unit${n} 词语重复: ${item.w}`);
    seenW.add(item.w);
    const dist = getDistractorChars(item.w, u.vocabList, 4);
    assert.ok(dist.length >= 3, `unit${n} 词 ${item.w} 干扰字不足 3 个`);
    assert.equal(new Set(dist).size, dist.length, `unit${n} 词 ${item.w} 干扰字存在重复`);
    for (const d of dist) {
      assert.ok(!item.w.includes(d), `unit${n} 词 ${item.w} 干扰字 ${d} 与答案重叠`);
    }
  }

  // 微休与家长抽查卡（5 关之间应有 4 组活力微休）
  assert.equal(u.microBreaks.length, 4, `unit${n} microBreaks 应为 4 组`);
  assert.equal(u.parentCheck.length, 3, `unit${n} parentCheck 应为 3 条`);

  units.push(u);
}

// 检查 2026 新版课文覆盖与旧版删除课文检查
const allLessonsText = units.map((u) => u.lessons).join(' ');
for (const oldName of BANNED_OLD_LESSONS) {
  assert.ok(!allLessonsText.includes(oldName), `lessons 中混入了已删除的旧版课文: ${oldName}`);
}
for (const newName of REQUIRED_NEW_LESSONS) {
  assert.ok(allLessonsText.includes(newName), `lessons 中缺少 2026 新版课文: ${newName}`);
}

// 检查所有单元正文 JSON 中不包含旧版课文名（防止文案残留）
const allJsonText = JSON.stringify(units);
for (const oldName of BANNED_OLD_LESSONS) {
  assert.ok(!allJsonText.includes(oldName), `数据内容中发现旧版已删课文残留: ${oldName}`);
}

// 检查关键正字
assert.ok(allJsonText.includes('白日曛'), '缺少正字：白日曛');
assert.ok(allJsonText.includes('返景入深林'), '缺少正字：返景入深林');
assert.ok(allJsonText.includes('露似真珠月似弓'), '缺少正字：露似真珠月似弓');
assert.ok(allJsonText.includes('溺而不返'), '缺少正字：溺而不返');
assert.ok(allJsonText.includes('信然'), '缺少正字：信然');
assert.ok(allJsonText.includes('差之毫厘'), '缺少正字：差之毫厘');
assert.ok(allJsonText.includes('一言既出，驷马难追'), '缺少正字：一言既出，驷马难追');
assert.ok(allJsonText.includes('明辨之'), '缺少正字：明辨之');
assert.ok(allJsonText.includes('鹤发童颜'), '缺少正字：鹤发童颜');

// 检查 9 个 HTML 文件均存在且无绝对根路径引用
for (const f of ['index.html', ...Array.from({ length: 8 }, (_, i) => `unit${i + 1}.html`)]) {
  const html = fs.readFileSync(path.join(rootDir, f), 'utf8');
  assert.ok(!/(href|src)="\/[^/]/i.test(html), `${f} 存在以 / 开头的绝对路径，会破坏 GitHub Pages 子目录`);
  assert.ok(!html.includes('role="dialog"'), `${f} 不应手动设置 role="dialog"`);
}

// 静态扫描 engine.js 确保彻底不含任何自评按钮文案
const engineSrc = fs.readFileSync(path.join(rootDir, 'js', 'engine.js'), 'utf8');
for (const bannedBtn of ['一笔不差，写全啦', '抓到缺漏', '我讲到了', '漏了这一条']) {
  assert.ok(!engineSrc.includes(bannedBtn), `engine.js 仍残留自评按钮文案: ${bannedBtn}`);
}

console.log('✅ 全部 8 个单元（2026新版）零自评程序判题、正字与相对路径校验 100% 通过！');
const totalVocab = units.reduce((acc, u) => acc + u.vocabList.length, 0);
assert.equal(totalVocab, 420, `总词数应为 420，实际为 ${totalVocab}`);
console.log(`统计：${units.length} 单元 | ${totalVocab} 必默词语 | ${units.length * 5} 显微镜易错字 | ${units.length * 4} 古诗文/积累排雷题 | ${units.length * 2} 综合抓漏破案题 | ${units.length * 4} 活力微休 | ${units.length * 3} 家长抽查快问`);
