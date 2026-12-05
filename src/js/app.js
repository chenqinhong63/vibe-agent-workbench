/**
 * app.js — 主入口：面板初始化、交互绑定、预览渲染
 *
 * 这层从参考站移植并重构，全部模块化：
 *   - 面板 DOM 挂载
 *   - 导航初始化
 *   - 工具栏统计
 *   - 面板交互（选题、文案、分镜、动效、生图、配音、确认门、渲染、发布、复盘）
 *   - 9:16 预览动效
 *   - 导出 / 剪贴板
 *   - 初始化容错
 */

(function (global) {
  'use strict';

  var store = global.vibe && global.vibe.store;
  var nav = global.vibe && global.vibe.nav;
  if (!store || !nav) {
    console.error('app.js: 依赖 store / nav 未初始化');
    return;
  }

  // ---------- 动效模板 ----------
  var TEMPLATES = {
    typewriter: { name: '打字机代码', desc: '代码逐字打出，跟口播同步' },
    bars:       { name: '数据柱状',   desc: '几个数字一比就懂' },
    timeline:   { name: '时间线',     desc: '步骤、历程、版本演进' },
    terminal:   { name: '终端日志',   desc: '命令跑起来，像真在操作' },
    formula:    { name: '公式推导',   desc: '一步一步把公式拆开' },
    counter:    { name: '数字滚动',   desc: '一个大数字砸出冲击力' }
  };

  // ---------- 确认门定义（按 spec.md：门 1 文案、门 2 分镜、门 3 费用） ----------
  var GATES = [
    { name: '门 1 · 文案与事实', desc: '口播稿逐句核对：数字、结论、例子都有出处，没有编的参数和没核实的说法。' },
    { name: '门 2 · 分镜与动效', desc: '每镜口播、代码、动效对得上；代码没有错别字，字幕不被遮挡，预览从头看一遍。' },
    { name: '门 3 · 费用确认',   desc: '确认总时长和 MAGI-2 预估费用，超预算就先砍时长，别渲完才心疼。' }
  ];

  // ---------- 默认文案模板 ----------
  var DEFAULT_SCRIPT = 'AI 不是记性差，是它的记事本就这么大。\n这个记事本叫上下文窗口，写满了，前面的就被挤掉。\n所以长对话要时不时总结一下，把重点重新说一遍。\n今天就试一次：聊长了，让它先总结，再继续。';

  // ---------- 候选选题（本地模板草稿，非实时热榜） ----------
  var TOPIC_PATTERNS = [
    { t: '为什么 AI 聊着聊着就「忘了」你说的话', d: '从上下文窗口讲起，一个比喻讲清', tag: '反常识' },
    { t: '提示词写得越长，AI 反而越笨？', d: '信息密度比长度重要，给对比例子', tag: '对比' },
    { t: '让 AI 先总结再回答，准确率差多少', d: '同一个问题两种问法，现场对比', tag: '实测' },
    { t: '普通人用 Agent，先自动化哪一件事', d: '不讲概念，只给一个当天能跑通的例子', tag: '落地' }
  ];

  // ---------- 工具 ----------
  function $(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  var toastTimer = null;
  function toast(msg) {
    var t = $('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2400);
  }

  function totalDur() {
    var scenes = store.getActive() && store.getActive().scenes ? store.getActive().scenes : [];
    return scenes.reduce(function (a, s) { return a + (Number(s.dur) || 0); }, 0);
  }

  function totalWords() {
    var scenes = store.getActive() && store.getActive().scenes ? store.getActive().scenes : [];
    return scenes.reduce(function (a, s) { return a + String(s.say || '').length; }, 0);
  }

  function cost() { return totalDur() * 0.08; }

  function gatesPassed() {
    var g = store.getActive() && store.getActive().gates ? store.getActive().gates : [false, false, false];
    return g.filter(Boolean).length;
  }

  // ---------- 工具栏统计 ----------
  function refreshStats() {
    $('statScenes').textContent = (store.getActive() && store.getActive().scenes) ? store.getActive().scenes.length : 0;
    $('statDur').textContent = totalDur() + 's';
    $('statWords').textContent = totalWords();
    $('statCost').textContent = '$' + cost().toFixed(2);
    // 渲染面板内数据
    $('kvScenes').textContent = (store.getActive() && store.getActive().scenes) ? store.getActive().scenes.length : 0;
    $('kvDur').textContent = totalDur() + 's';
    $('kvCost').textContent = '$' + cost().toFixed(2) + '（$0.08/秒）';
    $('kvGates').textContent = gatesPassed() + ' / 3 已过';
    var magiProv = $('magiProvider');
    $('kvProvider').textContent = magiProv ? magiProv.value : 'WaveSpeed';
    // T11 费用/时长上限：超了就锁渲染按钮并提示，不悄悄放过去
    var d = store.getActive();
    var cap = d && d.settings && d.settings.costLimit != null ? Number(d.settings.costLimit) : 10;
    var durCap = d && d.settings && d.settings.durationLimit != null ? Number(d.settings.durationLimit) : 300;
    var overCost = cost() > cap;
    var overDur = totalDur() > durCap;
    var bh = $('budgetHint');
    if (bh) {
      bh.textContent = overCost
        ? '已超费用上限 $' + cap.toFixed(2) + '（现在 $' + cost().toFixed(2) + '）：先砍分镜或调高上限，否则渲不了。'
        : (overDur
          ? '已超此时长上限 ' + durCap + ' 秒（现在 ' + totalDur() + ' 秒）：先砍分镜。'
          : '在上限内：费用 $' + cost().toFixed(2) + ' / $' + cap.toFixed(2) + '，时长 ' + totalDur() + 's / ' + durCap + 's。');
    }
    var rb = $('btnRender');
    if (rb) rb.disabled = overCost || overDur;
  }

  // ---------- 面板切换 ----------
  nav.onChange(function (evt) {
    if (evt.type === 'step') {
      _showPanel(evt.step);
      nav.renderNav();
    }
    if (evt.type === 'switch') {
      refreshStats();
      renderTopics();
      renderScenes();
      renderTplGrid();
      renderGates();
      renderQueue();
      renderDub();
      syncImgPanel();
      renderPreview();
      renderPub();
      renderRenderHint();
      _loadPanelData();
    }
    if (evt.type === 'update') {
      refreshStats();
      renderGates();
      renderQueue();
      // 修复：renderNav 是 steps.js 闭包里的局部函数，全局没有它；
      // 其他地方都用 nav.renderNav()，这里漏写了 nav.，一点选题/改文案/拆分镜
      // 触发 update 事件就抛 ReferenceError，拆分镜会中途断掉。
      nav.renderNav();
      renderDub();
    }
  });

  function _showPanel(i) {
    document.querySelectorAll('.panel').forEach(function (p) {
      p.classList.toggle('active', parseInt(p.getAttribute('data-panel'), 10) === i);
    });
  }

  /** 当切换项目时，将项目数据加载到 DOM 元素 */
  function _loadPanelData() {
    var d = store.getActive();
    if (!d) return;
    $('projTitle').value = d.title || '';
    if (d.script) $('scriptText').value = d.script.fullText || '';
    if (d.competitor) {
      $('bmHook').value = d.competitor.hook || '';
      $('bmStruct').value = d.competitor.structure || '';
      $('bmEnd').value = d.competitor.ending || '';
    }
    if (d.publish) {
      $('pubTitle').value = d.publish.title || '';
      $('pubTags').value = d.publish.tags || '';
      $('pubCover').value = d.publish.coverText || '';
    }
    if (d.settings) {
      if (d.settings.arkKey) $('arkKey').value = d.settings.arkKey;
      if (d.settings.magiKey) $('magiKey').value = d.settings.magiKey;
      $('magiProvider').value = d.settings.magiProvider || 'WaveSpeed';
      // T11 费用/时长上限：默认值来自 state.js 的 settings（10 美元 / 300 秒）
      if ($('budgetCap')) $('budgetCap').value = d.settings.costLimit != null ? d.settings.costLimit : 10;
      if ($('durCap')) $('durCap').value = d.settings.durationLimit != null ? d.settings.durationLimit : 300;
    }
    refreshScriptCount();
    renderRenderHint();
    renderPub();
  }

  // ---------- 步 0：选题 ----------
  function renderTopics() {
    var track = $('inTrack') ? $('inTrack').value.trim() : 'AI';
    var crowd = $('inCrowd') ? $('inCrowd').value.trim() : '新手';
    var list = $('topicList');
    if (!list) return;
    list.innerHTML = TOPIC_PATTERNS.map(function (tp, i) {
      return '<button type="button" class="topic' + (store.getTopicsPicked() === i ? ' picked' : '') + '" data-topic="' + i + '">'
        + '<span style="flex:1"><span class="t">' + esc(tp.t) + '</span><br /><span class="d">' + esc(tp.d) + ' · 赛道：' + esc(track) + ' · 人群：' + esc(crowd) + '</span></span>'
        + '<span class="tag">' + esc(tp.tag) + '</span></button>';
    }).join('');
    list.querySelectorAll('[data-topic]').forEach(function (b) {
      b.addEventListener('click', function () {
        var idx = parseInt(b.getAttribute('data-topic'), 10);
        store.setTopicsPicked(idx);
        $('projTitle').value = TOPIC_PATTERNS[idx].t;
        // 同步到项目
        store.updateNested('topic.pickedTopicIndex', idx);
        store.updateNested('title', TOPIC_PATTERNS[idx].t);
        renderTopics();
        toast('选题已定：' + TOPIC_PATTERNS[idx].t);
      });
    });
  }

  // ---------- 步 7：文案 ----------
  function refreshScriptCount() {
    var v = $('scriptText') ? $('scriptText').value : '';
    $('scriptCount').textContent = v.replace(/\s/g, '').length
      + ' 字 · 约 ' + Math.max(1, Math.round(v.replace(/\s/g, '').length / 4.2)) + ' 秒口播';
  }

  function _syncScriptToStore() {
    var text = $('scriptText') ? $('scriptText').value : '';
    store.updateNested('script.fullText', text);
    store.updateNested('script.wordCount', text.replace(/\s/g, '').length);
  }

  function splitScenes() {
    var text = $('scriptText') ? $('scriptText').value : '';
    var lines = text.split(/\n+/).map(function (s) { return s.trim(); }).filter(Boolean);
    if (!lines.length) { toast('先写点文案再拆分镜'); return; }
    var tpls = ['typewriter', 'bars', 'terminal', 'formula', 'counter', 'timeline'];
    var scenes = lines.map(function (line, i) {
      return {
        say: line,
        code: '// ' + line.slice(0, 18) + '\n// 在这里改屏幕上出现的代码',
        tpl: tpls[i % tpls.length],
        dur: Math.max(4, Math.round(line.length / 4.2)),
        img: ''
      };
    });
    store.updateNested('scenes', scenes);
    store.setCur(0);
    store.setTyped(0);
    renderScenes();
    renderPreview();
    refreshStats();
    renderDub();
    nav.goStep(8);
    toast('已拆成 ' + scenes.length + ' 镜，去逐镜改代码和动效');
  }

  // ---------- 步 8：分镜 ----------
  function renderScenes() {
    var container = $('sceneList');
    if (!container) return;
    var scenes = store.getActive() && store.getActive().scenes ? store.getActive().scenes : [];
    var cur = store.getCur();
    var html = '';
    scenes.forEach(function (s, i) {
      var opts = Object.keys(TEMPLATES).map(function (k) {
        return '<option value="' + k + '"' + (s.tpl === k ? ' selected' : '') + '>' + TEMPLATES[k].name + '</option>';
      }).join('');
      html += '<div class="scene-card' + (i === cur ? ' sel' : '') + '" data-scene="' + i + '">'
        + '<div class="scene-head">'
        + '<span class="no">分镜 ' + (i + 1) + '</span>'
        + '<select data-f="tpl" aria-label="动效模板">' + opts + '</select>'
        + '<span style="font-size:12.5px;color:var(--ink2)">时长</span>'
        + '<input type="number" data-f="dur" min="1" max="60" value="' + s.dur + '" aria-label="时长秒" />'
        + '<span style="font-size:12.5px;color:var(--ink2)">秒</span>'
        + '<span class="sp"></span>'
        + '<button type="button" class="btn small" data-act="preview">预览这镜</button>'
        + '<button type="button" class="btn small" data-act="del">删除</button>'
        + '</div>'
        + '<div class="scene-body">'
        + '<div><label class="f">口播词</label><textarea data-f="say" rows="3">' + esc(s.say) + '</textarea></div>'
        + '<div><label class="f">屏幕代码 / 画面文字</label><textarea class="code" data-f="code" rows="3">' + esc(s.code) + '</textarea></div>'
        + '<div class="wide"><label class="f">本镜生图提示词</label><textarea data-f="img" rows="2" placeholder="例：极简插画风，……画面里不要任何文字">' + esc(s.img || '') + '</textarea></div>'
        + '</div></div>';
    });
    container.innerHTML = html;

    // 绑定事件
    container.querySelectorAll('.scene-card').forEach(function (card, idx) {
      card.addEventListener('click', function () { selectScene(idx, false); });
      card.querySelectorAll('[data-f]').forEach(function (inp) {
        inp.addEventListener('input', function () {
          var f = inp.getAttribute('data-f');
          var val = f === 'dur' ? Math.max(1, Number(inp.value) || 1) : inp.value;
          _updateSceneField(idx, f, val);
        });
        inp.addEventListener('click', function (e) { e.stopPropagation(); });
      });
      card.querySelectorAll('[data-act]').forEach(function (btn) {
        btn.addEventListener('click', function (e) {
          e.stopPropagation();
          var act = btn.getAttribute('data-act');
          if (act === 'del') {
            _deleteScene(idx);
          } else {
            selectScene(idx, true);
          }
        });
      });
    });
  }

  function _updateSceneField(idx, field, val) {
    var d = store.getActive();
    if (!d || !d.scenes[idx]) return;
    d.scenes[idx][field] = val;
    store.updateNested('scenes', d.scenes);
    if (idx === store.getCur()) {
      store.setTyped(0);
      renderPreview();
      syncImgPanel();
    }
    refreshStats();
  }

  function _deleteScene(idx) {
    var d = store.getActive();
    if (!d || !d.scenes || d.scenes.length <= 1) { toast('至少留一镜'); return; }
    d.scenes.splice(idx, 1);
    store.updateNested('scenes', d.scenes);
    store.setCur(Math.min(store.getCur(), d.scenes.length - 1));
    store.setTyped(0);
    renderScenes();
    renderPreview();
    refreshStats();
    syncImgPanel();
    toast('已删除分镜 ' + (idx + 1));
  }

  function selectScene(i, play) {
    var d = store.getActive();
    if (!d || !d.scenes) return;
    var idx = Math.max(0, Math.min(i, d.scenes.length - 1));
    store.setCur(idx);
    store.setTyped(0);
    document.querySelectorAll('.scene-card').forEach(function (c, j) {
      c.classList.toggle('sel', j === idx);
    });
    $('fxSceneName').textContent = '分镜 ' + (idx + 1);
    renderTplGrid();
    renderPreview();
    syncImgPanel();
    if (play) startPlay();
  }

  // ---------- 步 9：动效模板 ----------
  function renderTplGrid() {
    var grid = $('tplGrid');
    if (!grid) return;
    var d = store.getActive();
    var cur = d && d.scenes && d.scenes[store.getCur()] ? d.scenes[store.getCur()] : null;
    grid.innerHTML = Object.keys(TEMPLATES).map(function (k) {
      return '<button type="button" class="tpl' + (cur && cur.tpl === k ? ' picked' : '') + '" data-tpl="' + k + '">'
        + '<span class="n">' + TEMPLATES[k].name + '</span><span class="d">' + TEMPLATES[k].desc + '</span></button>';
    }).join('');
    grid.querySelectorAll('[data-tpl]').forEach(function (b) {
      b.addEventListener('click', function () {
        var tpl = b.getAttribute('data-tpl');
        _updateSceneField(store.getCur(), 'tpl', tpl);
        store.setTyped(0);
        renderTplGrid();
        renderScenes();
        renderPreview();
        startPlay();
      });
    });
  }

  // ---------- 步 10：生图 ----------
  function syncImgPanel() {
    var d = store.getActive();
    var s = d && d.scenes && d.scenes[store.getCur()] ? d.scenes[store.getCur()] : null;
    if (s) $('imgPrompt').value = s.img || '';
    var hasKey = $('arkKey') ? $('arkKey').value.trim().length > 0 : false;
    $('imgHint').textContent = hasKey
      ? '已填 Ark Key：点生成会把这条任务按 Seedream 5.5 的参数记进下方清单（页面本身不直连方舟，出图在方舟控制台／即梦完成）。'
      : '还没填 Ark Key（左栏最后「模型设置」）：先复制提示词，去即梦或方舟控制台出图，一样能用。';
    var jobs = (d && d.imgJobs) ? d.imgJobs : [];
    $('imgJobs').innerHTML = jobs.length
      ? jobs.map(function (j) {
          return '<div class="topic" style="cursor:default"><span style="flex:1"><span class="t">分镜 ' + (j.scene + 1) + ' · ' + esc(j.size) + ' · ' + j.count + ' 张</span><br /><span class="d">' + esc((j.prompt || '').slice(0, 60)) + '…</span></span><span class="pill warn">' + esc(j.status) + '</span></div>';
        }).join('')
      : '';
  }

  function _addImgJob() {
    var prompt = $('imgPrompt') ? $('imgPrompt').value.trim() : '';
    if (!prompt) { toast('先给当前分镜写提示词'); return; }
    var size = $('imgSize') ? $('imgSize').value : '1440x2560';
    var count = $('imgCount') ? $('imgCount').value : '2';
    var hasKey = $('arkKey') ? $('arkKey').value.trim().length > 0 : false;
    var d = store.getActive();
    var job = { scene: store.getCur(), prompt: prompt, size: size, count: count, status: hasKey ? '已登记 · 待方舟出图' : '只有提示词 · 缺 Key' };
    if (!d.imgJobs) d.imgJobs = [];
    d.imgJobs.unshift(job);
    store.updateNested('imgJobs', d.imgJobs);
    syncImgPanel();
    toast(hasKey ? '已登记生图任务' : '已登记提示词（缺 Key，不冒充已生成）');
  }

  // ---------- 步 12：确认门 ----------
  function renderGates() {
    var card = $('gateCard');
    if (!card) return;
    var g = store.getActive() && store.getActive().gates ? store.getActive().gates : [false, false, false];
    card.innerHTML = GATES.map(function (gate, i) {
        return '<div class="gate' + (g[i] ? ' passed' : '') + '">'
          + '<div class="g-no">' + (g[i] ? '✓' : (i + 1)) + '</div>'
          + '<div class="g-main"><div class="g-name">' + gate.name + (i === 2 ? '（当前预估 <span class="mono">$' + cost().toFixed(2) + '</span>）' : '') + '</div>'
          + '<div class="g-desc">' + gate.desc + '</div></div>'
          + '<button type="button" class="btn small' + (g[i] ? '' : ' primary') + '" data-gate="' + i + '">' + (g[i] ? '已通过 · 撤销' : '确认通过') + '</button></div>';
      }).join('')
      + '<p class="hint">' + (gatesPassed() === 3 ? '三道门全过，去渲染步。' : '还差 ' + (3 - gatesPassed()) + ' 道门，渲染步的按钮不会放行。') + '</p>';

    card.querySelectorAll('[data-gate]').forEach(function (b) {
      b.addEventListener('click', function () {
        var i = parseInt(b.getAttribute('data-gate'), 10);
        var newGates = store.getActive() && store.getActive().gates ? store.getActive().gates.slice() : [false, false, false];
        newGates[i] = !newGates[i];
        store.updateNested('gates', newGates);
        renderGates();
        refreshStats();
        nav.renderNav();
        renderRenderHint();
      });
    });
  }

  // ---------- 步 13：渲染 ----------
  function renderRenderHint() {
    var hasKey = $('magiKey') ? $('magiKey').value.trim().length > 0 : false;
    $('renderHint').textContent = gatesPassed() < 3
      ? '先过完三道确认门（确认门那步），再回来排队。'
      : (hasKey
        ? '已填 MAGI-2 通道 Key：任务进队列后按通道参数提交。'
        : '还没填 MAGI-2 的 Key（左栏最后「模型设置」）：任务会以「缺 Key」状态进队列，填好 Key 再提交。');
  }

  function renderQueue() {
    var d = store.getActive();
    var queue = d && d.renderQueue ? d.renderQueue : [];
    if (!queue.length) {
      $('queueList').innerHTML = '<p class="empty">队列是空的。三道确认门全过后，把整片加进来。</p>';
      return;
    }
    $('queueList').innerHTML = queue.map(function (q) {
      return '<div class="q-item"><b>' + esc(q.title) + '</b><span>' + q.scenes + ' 镜 · ' + q.dur + 's</span>'
        + '<span class="mono">$' + q.cost.toFixed(2) + '</span><span>' + esc(q.provider) + '</span>'
        + '<span class="pill ' + (q.status.indexOf('缺') === 0 ? 'warn' : 'ok') + '">' + esc(q.status) + '</span></div>';
    }).join('');
  }

  function _addRenderJob() {
    if (gatesPassed() < 3) { toast('三道确认门还没全过，先去确认门那步'); nav.goStep(12); return; }
    // T11：超费用/时长上限时直接拦住，不进队列
    var d0 = store.getActive();
    var cap0 = d0 && d0.settings && d0.settings.costLimit != null ? Number(d0.settings.costLimit) : 10;
    var durCap0 = d0 && d0.settings && d0.settings.durationLimit != null ? Number(d0.settings.durationLimit) : 300;
    if (cost() > cap0) { toast('已超费用上限 $' + cap0 + '，先砍分镜或调高上限'); return; }
    if (totalDur() > durCap0) { toast('已超此时长上限 ' + durCap0 + ' 秒，先砍分镜'); return; }
    var hasKey = $('magiKey') ? $('magiKey').value.trim().length > 0 : false;
    var d = store.getActive();
    var job = {
      title: d.title || '未命名项目',
      scenes: d.scenes ? d.scenes.length : 0,
      dur: totalDur(),
      cost: cost(),
      provider: $('magiProvider') ? $('magiProvider').value : 'WaveSpeed',
      status: hasKey ? '待提交通道' : '缺 Key 排队'
    };
    if (!d.renderQueue) d.renderQueue = [];
    d.renderQueue.unshift(job);
    store.updateNested('renderQueue', d.renderQueue);
    renderQueue();
    nav.renderNav();
    toast(hasKey ? '已加入渲染队列' : '已排队：缺 MAGI-2 的 Key，不冒充已生成');
  }

  // ---------- 步 11：配音 ----------
  function renderDub() {
    var d = store.getActive();
    var jobs = d && d.dubJobs ? d.dubJobs : [];
    var hasKey = $('arkKey') ? $('arkKey').value.trim().length > 0 : false;
    $('dubHint').textContent = hasKey
      ? '已填 Ark Key：清单按豆包语音参数登记，合成在方舟控制台完成，页面不直连。'
      : '还没填 Ark Key（左栏最后「模型设置」）：清单照样排，状态标「缺 Key」，不冒充已合成。';
    if (!jobs.length) {
      $('dubList').innerHTML = '<p class="empty">还没生成。点上面按钮，按当前分镜逐镜排配音。</p>';
      return;
    }
    $('dubList').innerHTML = jobs.map(function (j) {
      var diff = j.est - j.dur;
      var flag = Math.abs(diff) <= 1
        ? '<span class="pill ok">对得上</span>'
        : '<span class="pill warn">' + (diff > 0 ? '配音长 ' + diff + 's，去拆分镜步加时长或删词' : '配音短 ' + Math.abs(diff) + 's，画面会空等') + '</span>';
      return '<div class="q-item"><b>分镜 ' + (j.scene + 1) + '</b><span>' + esc(j.say.slice(0, 22)) + '…</span>'
        + '<span>估 ' + j.est + 's / 分镜 ' + j.dur + 's</span>' + flag
        + '<span class="pill ' + (j.status.indexOf('缺') === 0 ? 'warn' : 'ok') + '">' + esc(j.status) + '</span></div>';
    }).join('');
  }

  function _genDub() {
    var speed = Number($('dubSpeed') ? $('dubSpeed').value : 1) || 1;
    var hasKey = $('arkKey') ? $('arkKey').value.trim().length > 0 : false;
    var d = store.getActive();
    var scenes = d && d.scenes ? d.scenes : [];
    var jobs = scenes.map(function (s, i) {
      return {
        scene: i,
        say: s.say || '',
        est: Math.max(2, Math.round(String(s.say || '').length / 4.2 / speed)),
        dur: Number(s.dur) || 0,
        status: hasKey ? '已登记 · 待方舟合成' : '缺 Key · 只有清单'
      };
    });
    store.updateNested('dubJobs', jobs);
    renderDub();
    nav.renderNav();
    toast(hasKey ? '配音清单已按 ' + jobs.length + ' 镜登记' : '清单已排好：缺 Ark Key，不冒充已合成');
  }

  // ---------- 步 15：发布 ----------
  function renderPub() {
    var d = store.getActive();
    $('pubHint').textContent = (d && d.publish && d.publish.published)
      ? '已记录发布。发完 24 小时去复盘步回填数据，别忘了。'
      : '发布包没定稿前别点「记录已发布」：记录了，复盘就按这条算。';
  }

  function _syncPubToStore() {
    store.updateNested('publish.title', $('pubTitle') ? $('pubTitle').value : '');
    store.updateNested('publish.tags', $('pubTags') ? $('pubTags').value : '');
    store.updateNested('publish.coverText', $('pubCover') ? $('pubCover').value : '');
  }

  function _markPublished() {
    if (!$('pubTitle') || !$('pubTitle').value.trim()) { toast('先把发布标题定稿再记录'); return; }
    _syncPubToStore();
    store.updateNested('publish.published', true);
    store.updateNested('publish.publishedAt', Date.now());
    renderPub();
    nav.renderNav();
    nav.goStep(15);
    toast('已记录发布，24 小时后回来填数据复盘');
  }

  function _copyPub() {
    if (!$('pubTitle') || !$('pubTitle').value.trim()) { toast('先写发布标题'); return; }
    var tags = ($('pubTags') ? $('pubTags').value : '').trim().split(/\s+/).filter(Boolean).map(function (x) { return '#' + x.replace(/^#/, ''); }).join(' ');
    var txt = $('pubTitle').value.trim() + (tags ? '\n' + tags : '') + (($('pubCover') && $('pubCover').value.trim()) ? '\n封面文案：' + $('pubCover').value.trim() : '');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(function () { toast('发布包已复制，去抖音粘贴'); }, function () { toast('复制失败，手动复制标题和标签'); });
    } else {
      toast('浏览器不支持一键复制，手动复制标题和标签');
    }
  }

  // ---------- 步 16：复盘 ----------
  function runReview() {
    var views = Number($('rvViews') ? $('rvViews').value : 0) || 0;
    var fin = Number($('rvFinish') ? $('rvFinish').value : 0) || 0;
    var likes = Number($('rvLikes') ? $('rvLikes').value : 0) || 0;
    var comments = Number($('rvComments') ? $('rvComments').value : 0) || 0;
    var note = $('rvNote') ? $('rvNote').value.trim() : '';
    var tips = [];
    if (!views && !fin) tips.push('数据还没回填：先把播放量和完播率填上，再谈改进。');
    if (fin > 0 && fin < 25) tips.push('完播率 ' + fin + '% 偏低：下一条只改开头——钩子提前到第一句，删掉所有铺垫。');
    if (fin >= 25 && fin < 40) tips.push('完播率 ' + fin + '% 中等：下一条只改中段——在掉人最狠的那一镜加一个反问或对比。');
    if (fin >= 40) tips.push('完播率 ' + fin + '% 不错：结构别动，下一条只换选题角度，复用这套结构。');
    if (views > 0 && likes / Math.max(views, 1) < 0.02) tips.push('点赞率低于 2%：结尾的动作指令再具体一点，给一个今天就能做的小实验。');
    if (comments >= 20) tips.push('评论量不错：把评论区问得最多的问题，直接定为下一条选题。');
    if (note) tips.push('你记下的观察：「' + note.slice(0, 40) + '」——写进下一条的选题备注，别只记在脑子里。');
    if (!tips.length) tips.push('数据太少，先按原结构再发一条攒样本，别急着改。');
    $('reviewList').innerHTML = tips.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('');
    $('reviewOut').style.display = 'block';
    store.updateNested('review', {
      views: views,
      finishRate: fin,
      likes: likes,
      comments: comments,
      note: note,
      reviewedAt: Date.now()
    });
  }

  // ---------- 预览动效 ----------
  store.setPlaying = function (val) {
    store._playing = val;
    nav._emit ? null : null;
  };
  // 暴露播放状态到全局
  global.vibe._playing = false;
  global.vibe._playTimer = null;
  global.vibe._typed = 0;

  function stopPlay() {
    global.vibe._playing = false;
    if (global.vibe._playTimer) { clearInterval(global.vibe._playTimer); global.vibe._playTimer = null; }
    $('pvPlay').textContent = '播放';
  }

  function startPlay() {
    stopPlay();
    global.vibe._playing = true;
    global.vibe._typed = 0;
    $('pvPlay').textContent = '暂停';
    renderPreview();
    var d = store.getActive();
    var s = d && d.scenes && d.scenes[store.getCur()] ? d.scenes[store.getCur()] : null;
    var totalTicks = Math.max(10, (Number(s && s.dur) || 5) * 5);
    global.vibe._playTimer = setInterval(function () {
      global.vibe._typed++;
      renderPreview();
      if (global.vibe._typed >= totalTicks) {
        stopPlay();
        var cur = store.getCur();
        var scenes = d && d.scenes ? d.scenes : [];
        if (cur < scenes.length - 1) {
          selectScene(cur + 1, true);
        }
      }
    }, 200);
  }

  function renderPreview() {
    var d = store.getActive();
    var s = d && d.scenes && d.scenes[store.getCur()] ? d.scenes[store.getCur()] : null;
    if (!s) return;
    $('pvSceneLabel').textContent = '分镜 ' + (store.getCur() + 1) + ' / ' + (d.scenes ? d.scenes.length : 1);
    $('pvTplName').textContent = TEMPLATES[s.tpl] ? TEMPLATES[s.tpl].name : '—';
    var frac = global.vibe._playing ? Math.min(1, global.vibe._typed / Math.max(10, (Number(s.dur) || 5) * 5)) : 0;
    $('pvProg').style.width = (frac * 100).toFixed(0) + '%';
    $('pvTime').textContent = (frac * (Number(s.dur) || 0)).toFixed(0) + 's / ' + s.dur + 's';
    $('pvCap').textContent = s.say || '';
    var stage = $('pvStage');
    var code = s.code || '';
    if (s.tpl === 'typewriter' || s.tpl === 'terminal') {
      var n = global.vibe._playing ? Math.floor(frac * code.length) : code.length;
      stage.innerHTML = '<span class="' + (global.vibe._playing ? 'fx-caret' : '') + '">' + esc(code.slice(0, n)) + '</span>';
    } else if (s.tpl === 'bars') {
      var vals = [35, 70, 100];
      var labs = code.split(/\n/).filter(Boolean);
      stage.innerHTML = '<div class="fx-bars">' + vals.map(function (v, i) {
        var h = global.vibe._playing ? Math.max(4, v * Math.min(1, frac * 1.6 - i * 0.25)) : v;
        return '<div class="col"><div class="bar" style="height:' + h + '%"></div><div class="lab">' + esc((labs[i] || ('数据 ' + (i + 1))).slice(0, 14)) + '</div></div>';
      }).join('') + '</div>';
    } else if (s.tpl === 'timeline') {
      var lines = code.split(/\n/).filter(Boolean);
      var show = global.vibe._playing ? Math.max(1, Math.ceil(frac * lines.length)) : lines.length;
      stage.innerHTML = '<div class="fx-timeline">' + lines.slice(0, show).map(function (l, i) {
        return '<div class="node"><b>第 ' + (i + 1) + ' 步</b><span>' + esc(l) + '</span></div>';
      }).join('') + '</div>';
    } else if (s.tpl === 'formula') {
      var fl = code.split(/\n/).filter(Boolean);
      stage.innerHTML = '<div class="fx-formula">' + fl.map(function (l, i) {
        return '<div class="' + (i === fl.length - 1 ? 'hl' : '') + '">' + esc(l) + '</div>';
      }).join('') + '<div class="sub">一步一步拆，不跳步</div></div>';
    } else if (s.tpl === 'counter') {
      var m = code.match(/\d[\d_]*/);
      var target = m ? Number(m[0].replace(/_/g, '')) : 100;
      var val = global.vibe._playing ? Math.floor(target * frac) : target;
      stage.innerHTML = '<div class="fx-big">' + val.toLocaleString('en-US') + '<small>' + esc(code.replace(/\d[\d_]*/, '').trim().slice(0, 24) || '关键数字') + '</small></div>';
    }
  }

  // ---------- 导出 Markdown ----------
  function doExport() {
    var d = store.getActive();
    var title = d ? d.title : '未命名项目';
    var scriptText = d && d.script ? d.script.fullText : '';
    var scenes = d && d.scenes ? d.scenes : [];
    var provider = d && d.settings ? d.settings.magiProvider : 'WaveSpeed';
    var out = store.exportMarkdown(title, scriptText, scenes, provider);
    var blob = new Blob([out], { type: 'text/markdown;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'vibe口播-分镜稿.md';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 400);
    toast('已导出文案＋分镜（.md）');
  }

  // ---------- 日报草稿 ----------
  function _genDaily() {
    var kw = $('inTrack') ? $('inTrack').value.trim() : '本赛道';
    var likes = Number($('dataLikes') ? $('dataLikes').value : 0) || 0;
    var favs = Number($('dataFavs') ? $('dataFavs').value : 0) || 0;
    var dry = likes ? (favs / likes).toFixed(2) : '—';
    var d = store.getActive();
    var lines = [
      '# ' + kw + ' 赛道日报（草稿）',
      '',
      '【盯爆款】雷达关键词：' + (($('radarKw') ? $('radarKw').value.trim() : '').split(/\n+/).join('、') || '—') + '；新冒出来的爆款跑完雷达后补在这里。当前样本干货指数：' + dry + '。',
      '【拆爆款】今日沉淀：钩子库新增前三句、分镜库新增拍摄清单、脚本模板按 10 段填空存好（在拆爆款步补）。',
      '【挖需求】评论区高频词先在评论步数一遍；商品词「' + (($('prodKw') ? $('prodKw').value.trim() : '') || '待填') + '」近 7 天新视频数跑完搜索后补。',
      '【管自己号】本期项目《' + (d ? d.title : '未命名') + '》：' + (d && d.scenes ? d.scenes.length : 0) + ' 镜 · ' + totalDur() + 's · 确认门 ' + gatesPassed() + '/3' + (d && d.publish && d.publish.published ? ' · 已发布，记得填 1h/6h/24h 体检' : ' · 未发布') + '。',
      '',
      '周报：把本周日报原样攒起来，只留榜单和结论，就能放社群。'
    ];
    $('dailyText').value = lines.join('\n');
    toast('日报草稿已生成，改完口径再用');
  }

  function _copyDaily() {
    var v = $('dailyText') ? $('dailyText').value.trim() : '';
    if (!v) { toast('先生成日报草稿'); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(v).then(function () { toast('日报已复制'); }, function () { toast('复制失败，长按手动复制'); });
    } else {
      toast('浏览器不支持一键复制，手动复制');
    }
  }

  // ---------- 初始化和事件绑定 ----------
  function safeInit(fn) {
    try { fn(); } catch (err) {
      if (console && console.error) console.error(err);
      var n = $('bootNote');
      if (n) { n.className = 'boot-note err'; n.style.display = 'block'; n.textContent = '页面有一部分没加载出来：' + (err && err.message ? err.message : err) + '。其余功能可以先用；还不行就关掉页面重新打开。'; }
    }
  }

  store.init();

  safeInit(function () {
    var d = store.getActive();
    $('scriptText').value = d && d.script && d.script.fullText ? d.script.fullText : DEFAULT_SCRIPT;
    refreshScriptCount();
  });

  safeInit(renderTopics);
  safeInit(renderScenes);
  safeInit(renderTplGrid);
  safeInit(renderGates);
  safeInit(renderQueue);
  safeInit(renderDub);
  safeInit(renderPub);
  safeInit(syncImgPanel);
  safeInit(refreshStats);
  safeInit(renderRenderHint);
  safeInit(renderPreview);
  safeInit(function () { nav.goStep(0); });

  // 项目标题实时同步
  safeInit(function () {
    if ($('projTitle')) {
      $('projTitle').addEventListener('input', function () {
        store.updateNested('title', $('projTitle').value);
      });
    }
  });

  // 项目切换
  safeInit(function () {
    if ($('projSelect')) {
      $('projSelect').addEventListener('change', function () {
        store.switchProject($('projSelect').value);
        // 更新项目切换器
        _updateProjSelect();
      });
    }
  });

  // 新建 / 删除项目
  safeInit(function () {
    if ($('btnNewProj')) {
      $('btnNewProj').addEventListener('click', function () {
        store.createProject('新项目');
        _updateProjSelect();
      });
    }
    if ($('btnDelProj')) {
      $('btnDelProj').addEventListener('click', function () {
        var id = store.getActiveId();
        if (!id) return;
        if (!confirm('确定删除当前项目？此操作不可恢复。')) return;
        store.deleteProject(id);
        _updateProjSelect();
      });
    }
  });

  // 工具栏导出
  safeInit(function () {
    if ($('btnExport')) $('btnExport').addEventListener('click', doExport);
  });

  // 步 0 按钮
  safeInit(function () {
    if ($('btnTopics')) $('btnTopics').addEventListener('click', function () { renderTopics(); toast('已按当前赛道和人群刷新候选'); });
  });

  // 步 7 按钮
  safeInit(function () {
    if ($('scriptText')) $('scriptText').addEventListener('input', function () {
      _syncScriptToStore();
      refreshScriptCount();
    });
    if ($('btnDraft')) {
      $('btnDraft').addEventListener('click', function () {
        var t = ($('projTitle') ? $('projTitle').value.trim() : '') || '这个知识点';
        $('scriptText').value = '先说结论：' + t + '，和你想的不一样。\n'
          + '（正文：一句话讲清机制，再给一个具体例子。）\n'
          + '（例子：把身边的场景代进来讲一遍。）\n'
          + '今天就试一次：按刚才的方法做一遍，做完回来评论区告诉我结果。';
        _syncScriptToStore();
        refreshScriptCount();
        toast('已套结构生成草稿，把括号里的换成你的内容');
      });
    }
    if ($('btnToScenes')) $('btnToScenes').addEventListener('click', splitScenes);
  });

  // 步 8 按钮
  safeInit(function () {
    if ($('btnAddScene')) {
      $('btnAddScene').addEventListener('click', function () {
        var d = store.getActive();
        if (!d.scenes) d.scenes = [];
        d.scenes.push({ say: '新的一句口播。', code: '// 新分镜的代码', tpl: 'typewriter', dur: 5, img: '' });
        store.updateNested('scenes', d.scenes);
        renderScenes();
        refreshStats();
        selectScene(d.scenes.length - 1, false);
      });
    }
  });

  // 步 10 按钮
  safeInit(function () {
    if ($('imgPrompt')) {
      $('imgPrompt').addEventListener('input', function () {
        var d = store.getActive();
        if (d && d.scenes && d.scenes[store.getCur()]) {
          d.scenes[store.getCur()].img = $('imgPrompt').value;
          store.updateNested('scenes', d.scenes);
          renderScenes();
        }
      });
    }
    if ($('btnCopyPrompt')) {
      $('btnCopyPrompt').addEventListener('click', function () {
        var v = $('imgPrompt') ? $('imgPrompt').value.trim() : '';
        if (!v) { toast('先给当前分镜写提示词'); return; }
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(v).then(function () { toast('提示词已复制'); }, function () { toast('复制失败，长按手动复制'); });
        } else {
          $('imgPrompt').select();
          toast('已选中，长按复制');
        }
      });
    }
    if ($('btnGenImg')) $('btnGenImg').addEventListener('click', _addImgJob);
  });

  // 步 11 按钮
  safeInit(function () {
    if ($('btnDubAll')) $('btnDubAll').addEventListener('click', _genDub);
    if ($('dubSpeed')) $('dubSpeed').addEventListener('change', function () { if (store.getActive() && store.getActive().dubJobs && store.getActive().dubJobs.length) _genDub(); });
  });

  // 步 13 按钮
  safeInit(function () {
    if ($('btnRender')) $('btnRender').addEventListener('click', _addRenderJob);
  });

  // 步 15 按钮
  safeInit(function () {
    if ($('btnCopyPub')) $('btnCopyPub').addEventListener('click', _copyPub);
    if ($('btnPubDone')) $('btnPubDone').addEventListener('click', _markPublished);
  });

  // 步 16 按钮
  safeInit(function () {
    if ($('btnReview')) $('btnReview').addEventListener('click', runReview);
  });

  // 模型设置 Key
  safeInit(function () {
    if ($('arkKey')) {
      $('arkKey').addEventListener('input', function () {
        $('arkState').textContent = $('arkKey').value.trim() ? '已填写（豆包＋Seedream 共用）' : '未填写';
        syncImgPanel();
        renderDub();
        // 如勾选记住，则存入 settings
        store.updateNested('settings.arkKey', $('arkKey').value.trim());
      });
    }
    if ($('magiKey')) {
      $('magiKey').addEventListener('input', function () {
        $('magiState').textContent = $('magiKey').value.trim() ? '已填写' : '未填写';
        renderRenderHint();
        store.updateNested('settings.magiKey', $('magiKey').value.trim());
      });
    }
    if ($('magiProvider')) {
      $('magiProvider').addEventListener('change', function () {
        refreshStats();
        renderRenderHint();
        store.updateNested('settings.magiProvider', $('magiProvider').value);
      });
    }
    // T11：费用/时长上限改动即存即生效
    if ($('budgetCap')) {
      $('budgetCap').addEventListener('input', function () {
        store.updateNested('settings.costLimit', Number($('budgetCap').value) || 0);
        refreshStats();
      });
    }
    if ($('durCap')) {
      $('durCap').addEventListener('input', function () {
        store.updateNested('settings.durationLimit', Number($('durCap').value) || 0);
        refreshStats();
      });
    }
  });

  // 预览播放控制
  safeInit(function () {
    if ($('pvPlay')) $('pvPlay').addEventListener('click', function () { global.vibe._playing ? stopPlay() : startPlay(); });
    if ($('pvPrev')) $('pvPrev').addEventListener('click', function () { stopPlay(); selectScene(store.getCur() - 1, false); });
    if ($('pvNext')) $('pvNext').addEventListener('click', function () { stopPlay(); selectScene(store.getCur() + 1, false); });
  });

  // 干货指数
  safeInit(function () {
    if ($('btnDryCalc')) {
      $('btnDryCalc').addEventListener('click', function () {
        var likes = Number($('dataLikes') ? $('dataLikes').value : 0) || 0;
        var favs = Number($('dataFavs') ? $('dataFavs').value : 0) || 0;
        if (!likes) { $('dryHint').textContent = '先填点赞数：点赞为 0 算不出指数。'; return; }
        var r = favs / likes;
        $('dryHint').textContent = '干货指数 = ' + favs + ' ÷ ' + likes + ' = ' + r.toFixed(2) + (r >= 0.7 ? '。≥ 0.7，干货型爆款，优先拆它。' : (r >= 0.4 ? '。在 0.4–0.7 之间，有干货成分，再结合起飞增速看。' : '。低于 0.4，更像情绪型/娱乐型，拆的时候重点看钩子。'));
      });
    }
  });

  // 评论需求词计数
  safeInit(function () {
    if ($('btnCmtCount')) {
      $('btnCmtCount').addEventListener('click', function () {
        var txt = $('cmtText') ? $('cmtText').value : '';
        var words = ['求带', '怎么收费', '怎么入门'];
        var parts = words.map(function (w) {
          var n = txt.split(w).length - 1;
          return '「' + w + '」出现 ' + n + ' 次';
        });
        $('cmtHint').textContent = parts.join(' · ') + '。出现最密的那个，就是选品单的第一名，去「挖需求」接着做。';
      });
    }
  });

  // 对标拆解 → 文案
  safeInit(function () {
    if ($('btnBmToScript')) {
      $('btnBmToScript').addEventListener('click', function () {
        var hook = $('bmHook') ? $('bmHook').value.trim() : '';
        var struct = $('bmStruct') ? $('bmStruct').value.trim() : '';
        var end = $('bmEnd') ? $('bmEnd').value.trim() : '';
        if (!hook && !struct && !end) { toast('先把对标的钩子、结构、结尾填上，再借结构'); return; }
        var t = ($('projTitle') ? $('projTitle').value.trim() : '') || '这个知识点';
        $('scriptText').value = '先说结论：' + t + '，和你想的不一样。' + (hook ? '（钩子借对标打法：' + hook + '，换成自己的说法）' : '')
          + '\n（正文按对标结构走：' + (struct || '比喻 → 例子 → 对比') + '，例子全换成自己的。）'
          + '\n' + (end ? '结尾照对标的动作设计：' + end + '。' : '今天就试一次：按刚才的方法做一遍，做完回来评论区告诉我结果。');
        _syncScriptToStore();
        refreshScriptCount();
        nav.goStep(7);
        toast('已按对标结构起草，去改成自己的词');
      });
    }
  });

  // 导航跳转按钮
  safeInit(function () {
    document.querySelectorAll('[data-goto-panel]').forEach(function (b) {
      b.addEventListener('click', function () { nav.goStep(Number(b.getAttribute('data-goto-panel'))); });
    });
  });

  // 日报
  safeInit(function () {
    if ($('btnDaily')) $('btnDaily').addEventListener('click', _genDaily);
    if ($('btnCopyDaily')) $('btnCopyDaily').addEventListener('click', _copyDaily);
  });

  // 项目切换器渲染
  function _updateProjSelect() {
    var sel = $('projSelect');
    if (!sel) return;
    var projects = store.loadProjects();
    var activeId = store.getActiveId();
    sel.innerHTML = projects.map(function (p) {
      return '<option value="' + p.id + '"' + (p.id === activeId ? ' selected' : '') + '>' + esc(p.title || '未命名项目') + '</option>';
    }).join('');
  }

  // 暴露给全局（用于 store onChange 中引用）
  global.vibe.app = {
    refreshStats: refreshStats,
    renderScenes: renderScenes,
    renderTplGrid: renderTplGrid,
    renderGates: renderGates,
    renderQueue: renderQueue,
    renderDub: renderDub,
    syncImgPanel: syncImgPanel,
    renderPub: renderPub,
    renderPreview: renderPreview,
    renderNav: nav.renderNav,
    updateProjSelect: _updateProjSelect,
    _updateProjSelect: _updateProjSelect
  };

})(window);
