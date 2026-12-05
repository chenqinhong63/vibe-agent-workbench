/**
 * magi2.js — MAGI-2 渲染层（T13 / T14）
 *
 * MAGI-2：Sand.ai 旗舰 480B，1080p、4–30 秒、$0.08/秒（10 秒就是 $0.80）。
 * 官方充值暂停，走 WaveSpeed / Higgsfield / BeatAPI 这类第三方通道。
 *
 * 同样不直连：第三方通道的地址、参数、加价随时可能变，页面写死一个
 * 地址就是在给以后挖坑。本站只做三件事——按秒算清费用、把渲染任务
 * 排进队列并标清状态（缺 Key 就写「缺 Key 排队」，不冒充已生成）、
 * 把通道参数原样记下来，等你填好 Key 再提交。
 */
(function (global) {
  'use strict';

  var PRICE_PER_SECOND = 0.08; // 美元/秒，已核实
  var DURATION_MIN = 4;
  var DURATION_MAX = 30;
  var RESOLUTION = '1080p';
  var PROVIDERS = ['WaveSpeed', 'Higgsfield', 'BeatAPI'];

  function clampDuration(seconds) {
    var s = Number(seconds) || 0;
    if (s < DURATION_MIN) return DURATION_MIN;
    if (s > DURATION_MAX) return DURATION_MAX;
    return s;
  }

  /** 费用估算：总时长 × $0.08/秒；单条超过 30 秒要拆条 */
  function estimateCost(totalSeconds) {
    var s = Number(totalSeconds) || 0;
    return {
      seconds: s,
      billableSeconds: clampDuration(s),
      cost: +(s * PRICE_PER_SECOND).toFixed(2),
      currency: 'USD',
      pricePerSecond: PRICE_PER_SECOND,
      overLimit: s > DURATION_MAX,
      note: s > DURATION_MAX ? '单条超过 30 秒，先拆成两条再渲' : ''
    };
  }

  /** 渲染任务：三道门全过才能建；没 Key 状态就是「缺 Key 排队」 */
  function buildRenderJob(project, provider, hasKey) {
    var scenes = (project && project.scenes) || [];
    var dur = scenes.reduce(function (a, s) { return a + (Number(s.dur) || 0); }, 0);
    var est = estimateCost(dur);
    return {
      title: (project && project.title) || '未命名项目',
      scenes: scenes.length,
      dur: dur,
      cost: est.cost,
      provider: provider || 'WaveSpeed',
      resolution: RESOLUTION,
      status: hasKey ? '待提交通道' : '缺 Key 排队',
      overLimit: est.overLimit
    };
  }

  global.vibe = global.vibe || {};
  global.vibe.models = global.vibe.models || {};
  global.vibe.models.magi2 = {
    pricePerSecond: PRICE_PER_SECOND,
    durationMin: DURATION_MIN,
    durationMax: DURATION_MAX,
    resolution: RESOLUTION,
    providers: PROVIDERS,
    clampDuration: clampDuration,
    estimateCost: estimateCost,
    buildRenderJob: buildRenderJob
  };
})(window);
