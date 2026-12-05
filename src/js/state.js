/**
 * state.js — 状态管理（Project 模型、localStorage 读写、项目切换）
 *
 * Done means（T02）：
 *   - 创建新项目 → 写入 localStorage → 刷新后保留
 *   - 切换项目 → 当前项目数据正确加载
 *   - 删除项目 → 从列表中移除
 *   - 导出项目 → 生成有效 Markdown
 */

(function (global) {
  'use strict';

  var STORAGE_KEY = 'vibe_agent_projects';

  // ---------- 工具 ----------
  function uuid() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = (Math.random() * 16) | 0;
      return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    });
  }

  function now() { return Date.now(); }

  function deepClone(obj) { return JSON.parse(JSON.stringify(obj)); }

  // ---------- 空项目模板（plan.md 中 Project 的所有字段） ----------
  function emptyProject(title) {
    var t = title || '未命名项目';
    return {
      id: uuid(),
      title: t,
      createdAt: now(),
      updatedAt: now(),
      topic: {
        keyword: '',
        crowd: '',
        targetDuration: 45,
        pickedTopicIndex: -1
      },
      competitor: {
        link: '',
        hook: '',
        structure: '',
        ending: ''
      },
      script: {
        fullText: '',
        wordCount: 0
      },
      scenes: [],
      dubJobs: [],
      imgJobs: [],
      renderQueue: [],
      gates: [false, false, false],
      settings: {
        arkKey: '',         // 默认不记忆
        rememberKey: false,
        magiKey: '',
        magiProvider: 'WaveSpeed',
        costLimit: 10,
        durationLimit: 300
      },
      publish: {
        title: '',
        tags: '',
        coverText: '',
        published: false,
        publishedAt: null
      },
      review: {
        views: 0,
        finishRate: 0,
        likes: 0,
        comments: 0,
        note: '',
        reviewedAt: null
      }
    };
  }

  // ---------- 20 步导航定义 ----------
  // 与 steps.js 中 STEPS 保持同步，用于状态标签展示
  var STEP_DEFS = [
    { name: '搜',              model: '底层零件 1/4 · 全平台按关键词搜', hasState: false },
    { name: '数据',            model: '底层零件 2/4 · 单条视频数据',     hasState: false },
    { name: '逐字稿',          model: '底层零件 3/4 · 含画面描述',       hasState: false },
    { name: '评论',            model: '底层零件 4/4 · 读别人评论区',     hasState: false },
    { name: '盯爆款',          model: '模块 1 · 搜＋数据定时跑',         hasState: false },
    { name: '拆爆款',          model: '模块 2 · 拆成能复用的三件套',     hasState: false },
    { name: '挖需求',          model: '模块 3 · 从评论里挖',             hasState: false },
    { name: 'AI 文案',         model: '做视频 · 豆包 · 火山方舟',       hasState: 'script' },
    { name: '拆分镜',          model: '做视频 · 一镜一句口播',           hasState: 'scenes' },
    { name: '代码动效剪辑',    model: '做视频 · 6 种动效模板',           hasState: 'scenes' },
    { name: '生图素材',        model: '做视频 · Seedream 5.5',           hasState: 'scenes' },
    { name: '口播配音',        model: '做视频 · 豆包语音合成',           hasState: 'dub' },
    { name: '三道确认门',      model: '做视频 · 不过审不渲染',           hasState: 'gates' },
    { name: '视频渲染',        model: '做视频 · MAGI-2 · $0.08/秒',     hasState: 'render' },
    { name: '发布确认',        model: '做视频 · 发布包定稿再发',         hasState: 'publish' },
    { name: '复盘·自我改进',   model: '做视频 · 发完 24h 回填',          hasState: 'review' },
    { name: '管自己号',        model: '模块 4 · 发完之后管自己',         hasState: false },
    { name: '日报·周报',       model: '组合 · 四模块拼起来＋定时',       hasState: false },
    { name: '使用限制',        model: '官方实验性 · 先小量试',           hasState: false },
    { name: '模型设置',        model: 'Key 只填一次',                     hasState: 'settings' }
  ];

  // ---------- 状态仓库 ----------
  var _projects = [];       // 项目列表（元数据，用于项目切换器）
  var _activeId = null;     // 当前项目 id
  var _active = null;       // 当前项目完整数据
  var _listeners = [];      // 订阅者
  var _step = 0;            // 当前步骤索引 0-19
  var _playing = false;
  var _playTimer = null;
  var _typed = 0;
  var _cur = 0;             // 当前分镜索引
  var _topicsPicked = -1;

  // ---------- 事件 ----------
  function onChange(fn) { _listeners.push(fn); }
  function _emit(evt) { _listeners.forEach(function (fn) { fn(evt); }); }

  // ---------- 持久化 ----------
  function _loadAll() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          _projects = parsed;
          // 恢复当前活跃项目
          if (_activeId && _projects.length) {
            var found = _projects.find(function (p) { return p.id === _activeId; });
            if (found) { _active = found; } else { _active = _projects[0]; _activeId = _active.id; }
          } else if (_projects.length) {
            _active = _projects[0];
            _activeId = _active.id;
          } else {
            _active = null;
            _activeId = null;
          }
          return;
        }
      }
    } catch (e) {
      if (console && console.warn) console.warn('localStorage 读取失败:', e);
    }
    _projects = [];
    _active = null;
    _activeId = null;
  }

  function _saveAll() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(_projects));
    } catch (e) {
      if (console && console.error) console.error('localStorage 写入失败:', e);
    }
  }

  // ---------- 公开 API ----------

  /** 刷新项目列表 */
  function loadProjects() {
    _loadAll();
    _emit({ type: 'list' });
    return deepClone(_projects);
  }

  /** 获取当前项目完整数据 */
  function getActive() {
    if (!_active) return null;
    return deepClone(_active);
  }

  /** 当前项目 id */
  function getActiveId() { return _activeId; }

  /** 当前步骤 */
  function getStep() { return _step; }
  function setStep(n) { _step = n; _emit({ type: 'step', step: n }); }

  /** 当前分镜索引 */
  function getCur() { return _cur; }
  function setCur(n) { _cur = n; _emit({ type: 'cur', cur: n }); }

  /** 播放状态 */
  function isPlaying() { return _playing; }

  function setPlaying(val) {
    _playing = val;
    _emit({ type: 'playing', playing: val });
  }

  function getTyped() { return _typed; }
  function setTyped(v) { _typed = v; }

  function getTopicsPicked() { return _topicsPicked; }
  function setTopicsPicked(v) { _topicsPicked = v; }

  /** 创建新项目，设为当前 */
  function createProject(title) {
    var p = emptyProject(title);
    _projects.unshift(p);
    _active = p;
    _activeId = p.id;
    _step = 0;
    _cur = 0;
    _topicsPicked = -1;
    _saveAll();
    _emit({ type: 'list' });
    _emit({ type: 'switch', id: p.id });
    return deepClone(p);
  }

  /** 切换项目 */
  function switchProject(id) {
    if (_activeId === id) return;
    // 先同步旧项目到列表
    if (_active) {
      _active.updatedAt = now();
    }
    _loadAll();
    var found = _projects.find(function (p) { return p.id === id; });
    if (!found) { return; }
    _active = found;
    _activeId = id;
    _active.updatedAt = now();
    _saveAll();
    _step = 0;
    _cur = 0;
    _topicsPicked = -1;
    _emit({ type: 'list' });
    _emit({ type: 'switch', id: id });
  }

  /** 删除项目 */
  function deleteProject(id) {
    _projects = _projects.filter(function (p) { return p.id !== id; });
    if (_activeId === id) {
      _active = _projects.length ? _projects[0] : null;
      _activeId = _active ? _active.id : null;
      _step = 0;
      _cur = 0;
      _topicsPicked = -1;
      if (_active) _emit({ type: 'switch', id: _active.id });
      else _emit({ type: 'list' });
    } else {
      _emit({ type: 'list' });
    }
    _saveAll();
  }

  /** 更新当前项目字段 */
  function updateActive(partial) {
    if (!_active) return;
    Object.assign(_active, partial);
    _active.updatedAt = now();
    _saveAll();
    _emit({ type: 'update', data: deepClone(_active) });
  }

  /** 更新当前项目的嵌套字段 */
  function updateNested(path, value) {
    if (!_active) return;
    var keys = path.split('.');
    var obj = _active;
    for (var i = 0; i < keys.length - 1; i++) {
      if (!obj[keys[i]]) obj[keys[i]] = {};
      obj = obj[keys[i]];
    }
    obj[keys[keys.length - 1]] = value;
    _active.updatedAt = now();
    _saveAll();
    _emit({ type: 'update', data: deepClone(_active) });
  }

  /** 导出 Markdown */
  function exportMarkdown(title, scriptText, scenes, magiProvider) {
    var out = '# ' + (title || 'vibe 口播项目') + '\n\n';
    out += '## 口播稿\n\n' + (scriptText || '') + '\n\n';
    out += '## 分镜\n';
    if (scenes && scenes.length) {
      scenes.forEach(function (s, i) {
        var tplName = s.tpl || 'typewriter';
        out += '\n### 分镜 ' + (i + 1) + '（' + tplName + ' · ' + (s.dur || 0) + 's）\n';
        out += '- 口播：' + (s.say || '') + '\n';
        out += '- 屏幕代码：\n' + (s.code || '') + '\n';
        out += '- 生图提示词：' + (s.img || '（未填）') + '\n';
      });
    }
    out += '\n## 渲染\n';
    out += '- 通道：' + (magiProvider || 'WaveSpeed') + '\n';
    out += '- 费用估算：以通道实时账单为准\n';
    out += '- 确认门状态：详见工作台\n';
    return out;
  }

  // ---------- 初始化 ----------
  function init() {
    _loadAll();
    _emit({ type: 'list' });
  }

  // ---------- 导出到全局 ----------
  global.vibe = global.vibe || {};
  global.vibe.store = {
    onChange: onChange,
    loadProjects: loadProjects,
    getActive: getActive,
    getActiveId: getActiveId,
    getStep: getStep,
    setStep: setStep,
    getCur: getCur,
    setCur: setCur,
    isPlaying: isPlaying,
    setPlaying: setPlaying,
    getTyped: getTyped,
    setTyped: setTyped,
    getTopicsPicked: getTopicsPicked,
    setTopicsPicked: setTopicsPicked,
    createProject: createProject,
    switchProject: switchProject,
    deleteProject: deleteProject,
    updateActive: updateActive,
    updateNested: updateNested,
    exportMarkdown: exportMarkdown,
    init: init,
    STEP_DEFS: STEP_DEFS
  };

})(window);
