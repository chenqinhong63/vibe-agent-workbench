/**
 * orchestrator.js — 智能体编排器（T16）
 *
 * 这就是本站“带智能体”的意思：不是一个聊天框，而是一个按步骤执行、
 * 每步留痕、可回退、到确认门就停下的编排器。
 *
 * 流程：选题 → 文案 → 拆分镜 → 动效 → 生图提示词 → 配音清单 → 停在确认门。
 * 上一步的输出就是下一步的输入；每步的结果都写进项目的 agentLog（留痕，
 * 刷新后还在）；确认门没过，后续步骤锁着；回退修改后，后面的门自动重置，
 * 标「需重新确认」。
 *
 * 不做的事：不自动过确认门、不自动发、不自动调模型出图出视频。
 * 文案用内置草稿、生图只出提示词——没填 Key 就不冒充已生成。
 */
(function (global) {
  'use strict';

  function $(id) { return document.getElementById(id); }

  function now() {
    var d = new Date();
    return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2) + ':' + ('0' + d.getSeconds()).slice(-2);
  }

  function log(step, result) {
    var store = global.vibe && global.vibe.store;
    var list = $('agentLog');
    var entry = { time: now(), step: step, result: result };
    if (store) {
      var d = store.getActive();
      var logs = (d && d.agentLog) ? d.agentLog.slice() : [];
      logs.push(entry);
      store.updateNested('agentLog', logs);
    }
    if (list) {
      var div = document.createElement('div');
      div.className = 'q-item';
      div.innerHTML = '<b>' + entry.time + '</b><span>' + entry.step + '</span><span>' + entry.result + '</span>';
      list.appendChild(div);
    }
    return entry;
  }

  function sleep(ms) { return new Promise(function (res) { setTimeout(res, ms); }); }

  function click(id) {
    var el = $(id);
    if (!el) return false;
    el.click();
    return true;
  }

  /** 一键跑流程：按顺序执行，到确认门停下 */
  function run() {
    var store = global.vibe && global.vibe.store;
    var nav = global.vibe && global.vibe.nav;
    if (!store || !nav) return;
    if (!store.getActive()) {
      store.createProject('新项目');
      log('新建项目', '没有当前项目，先建一个');
    }
    var btn = $('btnAgentRun');
    if (btn) btn.disabled = true;
    var chain = Promise.resolve();

    chain = chain.then(function () {
      log('1 · 选题', '从候选选题里取第一条');
      var first = document.querySelector('#topicList [data-topic]');
      if (first) first.click();
      return sleep(300);
    }).then(function () {
      var ta = $('scriptText');
      if (ta && !ta.value.trim()) {
        var title = ($('projTitle') ? $('projTitle').value.trim() : '') || '这个知识点';
        ta.value = '先说结论：' + title + '，和你想的不一样。\n'
          + '再看一个真实例子：把最常见的那个误会拆开。\n'
          + '今天就试一次：按刚才的方法做一遍，做完回来告诉我结果。';
        ta.dispatchEvent(new global.Event('input', { bubbles: true }));
        log('2 · 文案', '内置草稿已写好，去改成自己的词');
      } else {
        log('2 · 文案', '文案已有内容，保留原稿不覆盖');
      }
      return sleep(300);
    }).then(function () {
      click('btnToScenes');
      var n = (store.getActive().scenes || []).length;
      log('3 · 拆分镜', '已按句拆成 ' + n + ' 镜，动效已按顺序排好');
      return sleep(300);
    }).then(function () {
      var d = store.getActive();
      var scenes = (d && d.scenes) || [];
      var ark = global.vibe.models && global.vibe.models.ark;
      var filled = 0;
      scenes.forEach(function (s, i) {
        if (!s.img) {
          s.img = ark ? ark.buildImagePrompt(s) : '极简插画风，画面里不要任何文字。画面内容：' + (s.say || '');
          filled++;
        }
      });
      if (filled) store.updateNested('scenes', scenes);
      log('4 · 生图提示词', '补了 ' + filled + ' 镜的提示词（只出提示词，不冒充已出图）');
      return sleep(300);
    }).then(function () {
      click('btnDubAll');
      log('5 · 配音清单', '已按分镜排好配音清单');
      return sleep(300);
    }).then(function () {
      nav.goStep(12);
      log('6 · 确认门', '已停在确认门，等你点头：文案、分镜、费用，三道全过才能渲染');
      if (btn) btn.disabled = false;
    }).catch(function (err) {
      log('出错', String(err && err.message ? err.message : err));
      if (btn) btn.disabled = false;
    });
  }

  /** 回退：回到上一步，确认门重置，需重新确认 */
  function back() {
    var store = global.vibe && global.vibe.store;
    var nav = global.vibe && global.vibe.nav;
    if (!store || !nav) return;
    store.updateNested('gates', [false, false, false]);
    nav.goStep(7);
    log('回退', '回到文案那步改，确认门已重置，改完要重新确认');
  }

  var _initDone = false;
  function init() {
    if (_initDone) return;
    _initDone = true;
    var runBtn = $('btnAgentRun');
    if (runBtn) runBtn.addEventListener('click', run);
    var backBtn = $('btnAgentBack');
    if (backBtn) backBtn.addEventListener('click', back);
    // 恢复留痕：刷新后把 agentLog 重新画出来
    var store = global.vibe && global.vibe.store;
    var list = $('agentLog');
    if (store && list) {
      var d = store.getActive();
      (d && d.agentLog ? d.agentLog : []).forEach(function (e) {
        var div = document.createElement('div');
        div.className = 'q-item';
        div.innerHTML = '<b>' + e.time + '</b><span>' + e.step + '</span><span>' + e.result + '</span>';
        list.appendChild(div);
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  global.vibe = global.vibe || {};
  global.vibe.agent = { run: run, back: back, log: log };
})(window);
