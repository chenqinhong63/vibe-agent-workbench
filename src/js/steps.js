/**
 * steps.js — 20 步导航：渲染、点击切换、高亮、状态标签
 *
 * T03 Done means：
 *   - 20 步在左侧导航正确渲染
 *   - 点击任意步骤，主工作区切换到对应面板
 *   - 当前步骤高亮
 *   - 步骤状态标签（当前/已完成/计数）正确显示
 */

(function (global) {
  'use strict';

  var store = global.vibe && global.vibe.store;
  if (!store) {
    console.error('steps.js: vibe.store 未初始化，请先加载 state.js');
    return;
  }

  // ---------- 20 步定义 ----------
  // 与 state.js STEP_DEFS 保持同步
  var STEPS = store.STEP_DEFS || [];

  // ---------- 渲染导航 ----------
  function renderNav() {
    var nav = document.getElementById('navSteps');
    if (!nav) return;
    var curStep = store.getStep();
    var activeData = store.getActive();
    var html = '';
    STEPS.forEach(function (st, i) {
      var cls = 'step';
      if (i === curStep) cls += ' open current';
      else if (i > curStep) cls += ' open'; // 默认只展开当前及前面的
      else cls += '';

      // 状态标签
      var stateTag = '';
      if (i === 12) {
        // 确认门步
        var gatesPassed = (activeData && activeData.gates) ? activeData.gates.filter(Boolean).length : 0;
        if (gatesPassed === 3) {
          stateTag = '<span class="step-state done">3/3</span>';
        } else if (curStep > 12) {
          stateTag = '<span class="step-state done">' + gatesPassed + '/3</span>';
        } else {
          stateTag = '<span class="step-state now">' + gatesPassed + '/3</span>';
        }
      } else if (i === 11 && activeData && activeData.dubJobs && activeData.dubJobs.length) {
        stateTag = '<span class="step-state done">' + activeData.dubJobs.length + ' 镜</span>';
      } else if (i === 13 && activeData && activeData.renderQueue && activeData.renderQueue.length) {
        stateTag = '<span class="step-state done">' + activeData.renderQueue.length + ' 条</span>';
      } else if (i === 14 && activeData && activeData.publish && activeData.publish.published) {
        stateTag = '<span class="step-state done">已发</span>';
      } else if (i === curStep) {
        stateTag = '<span class="step-state now">当前</span>';
      }

      // 子步骤
      var subsHtml = (st.subs || []).map(function (s, j) {
        return '<li' + (j === 0 ? ' class="hot"' : '') + '>' + esc(s) + '</li>';
      }).join('');

      html += '<div class="' + cls + '">'
        + '<button type="button" class="step-btn" data-goto="' + i + '" aria-label="步骤 ' + (i + 1) + '：' + esc(st.name) + '">'
        + '<span class="step-num">' + (i === 19 ? '⚙' : (i + 1)) + '</span>'
        + '<span class="step-name">' + esc(st.name)
        + '<span class="step-model">' + esc(st.model) + '</span></span>'
        + stateTag
        + '</button>'
        + '<ul class="subs">' + subsHtml + '</ul>'
        + '</div>';
    });

    nav.innerHTML = html;

    // 绑定点击
    var btns = nav.querySelectorAll('[data-goto]');
    btns.forEach(function (b) {
      b.addEventListener('click', function () {
        var idx = parseInt(b.getAttribute('data-goto'), 10);
        if (idx >= 0 && idx < 20) goStep(idx);
      });
    });
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /** 切换到指定步骤 */
  function goStep(i) {
    if (i < 0 || i > 19) return;
    store.setStep(i);
    _showPanel(i);
    renderNav();
    // 移动端滚动到工作区
    if (window.innerWidth < 900) {
      var stage = document.getElementById('stage');
      if (stage) stage.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  /** 显示对应面板 */
  function _showPanel(i) {
    var panels = document.querySelectorAll('.panel');
    panels.forEach(function (p) {
      var pIdx = parseInt(p.getAttribute('data-panel'), 10);
      p.classList.toggle('active', pIdx === i);
    });
  }

  // ---------- 订阅 store 变化，自动刷新导航 ----------
  store.onChange(function (evt) {
    if (evt.type === 'list' || evt.type === 'switch' || evt.type === 'update') {
      renderNav();
    }
    if (evt.type === 'step') {
      _showPanel(evt.step);
      renderNav();
    }
  });

  // ---------- 导出 ----------
  global.vibe = global.vibe || {};
  global.vibe.nav = {
    renderNav: renderNav,
    goStep: goStep,
    STEPS: STEPS,
    // app.js 订阅导航变化用 nav.onChange；直接转发给 store.onChange，
    // store.setStep/switch/update 发的事件类型（step/switch/update）与 app.js 期望的一致。
    // 修复：此前导出里没有 onChange，app.js 加载时在此处抛错，整个工作台起不来。
    onChange: function (fn) { store.onChange(fn); }
  };

})(window);
