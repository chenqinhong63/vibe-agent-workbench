/**
 * 冒烟测试（T17）：node tests/smoke.js
 * 走一遍完整流程：新建项目 → 选题 → 文案 → 拆 3 镜 → 智能体跑流程 →
 * 确认门不停在原地（不自动过门）→ 费用上限锁渲染 → 回退重置确认门。
 * 要求 jsdom：npm i -D jsdom（只在测试机上用，不进仓库）。
 */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const dir = path.resolve(__dirname, '..');
const errors = [];
const dom = new JSDOM(fs.readFileSync(path.join(dir, 'index.html'), 'utf8'), {
  url: 'http://localhost/', runScripts: 'outside-only', pretendToBeVisual: true,
});
const { window } = dom;
window.addEventListener('error', e => errors.push('window error: ' + e.message));
for (const f of ['src/js/state.js', 'src/js/steps.js', 'src/js/models/ark.js', 'src/js/models/magi2.js', 'src/js/app.js', 'src/js/agent/orchestrator.js']) {
  window.eval(fs.readFileSync(path.join(dir, f), 'utf8'));
}
window.document.dispatchEvent(new window.Event('DOMContentLoaded', { bubbles: true }));

const d = window.document;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
function check(name, ok, extra) {
  if (ok) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name, extra || ''); }
}

(async () => {
  check('20 个面板', d.querySelectorAll('.panel').length === 20);
  check('导航 20 项', d.getElementById('navSteps').children.length === 20);
  check('模型层已加载', window.vibe.models.ark.seedreamModel === 'doubao-seedream-5-5-261028'
    && window.vibe.models.magi2.estimateCost(10).cost === 0.8);

  d.getElementById('btnNewProj').click();
  check('新建项目写 localStorage', (window.localStorage.getItem('vibe_agent_projects') || '').length > 10);
  d.querySelector('#topicList [data-topic]').click();
  check('选题后标题已填', d.getElementById('projTitle').value.length > 0);

  // 智能体一键跑流程（异步，每步约 300ms）
  d.getElementById('btnAgentRun').click();
  await sleep(2500);
  const logs = (window.vibe.store.getActive().agentLog || []);
  check('智能体留痕 ≥ 6 步', logs.length >= 6, 'got ' + logs.length);
  check('智能体停在确认门（第 12 步）', d.querySelector('.panel.active').getAttribute('data-panel') === '12');
  check('确认门没有被自动通过', window.vibe.store.getActive().gates.join(',') === 'false,false,false');
  check('拆出 3 镜', (window.vibe.store.getActive().scenes || []).length === 3);
  // 时长按文案字数算，不写死：费用 = 总时长 × $0.08/秒
  const expDur = (window.vibe.store.getActive().scenes || []).reduce((a, s) => a + (Number(s.dur) || 0), 0);
  check('统计与分镜一致（' + expDur + 's / $' + (expDur * 0.08).toFixed(2) + '）',
    d.getElementById('statScenes').textContent === '3'
    && d.getElementById('statDur').textContent === expDur + 's'
    && d.getElementById('statCost').textContent === '$' + (expDur * 0.08).toFixed(2));

  // 费用上限：把上限调到 $0.50，渲染按钮必须锁住
  const cap = d.getElementById('budgetCap');
  cap.value = '0.5';
  cap.dispatchEvent(new window.Event('input', { bubbles: true }));
  check('超费用上限锁住渲染', d.getElementById('btnRender').disabled === true);
  check('超限提示写明金额', d.getElementById('budgetHint').textContent.indexOf('$0.50') >= 0);
  cap.value = '10';
  cap.dispatchEvent(new window.Event('input', { bubbles: true }));
  check('上限调回后解锁', d.getElementById('btnRender').disabled === false);

  // 回退：确认门重置，回到文案那步
  d.getElementById('btnAgentBack').click();
  await sleep(200);
  check('回退后确认门重置', window.vibe.store.getActive().gates.join(',') === 'false,false,false');
  check('回退后停在文案（第 7 步）', d.querySelector('.panel.active').getAttribute('data-panel') === '7');

  check('全程零报错', errors.length === 0, errors.join(' | '));
  console.log('\n' + pass + ' 通过，' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
})();
