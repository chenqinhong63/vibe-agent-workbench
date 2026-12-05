/**
 * ark.js — 火山方舟模型调用层（T13）
 *
 * 覆盖：豆包文本（写口播稿）+ Seedream 5.5 生图。
 * 豆包与 Seedream 共用同一个火山方舟 Ark Key，在「模型设置」里填一次。
 *
 * 为什么页面本身不直连方舟：
 * 1. 方舟 API 不接受从任意公开静态页发来的浏览器跨域请求，浏览器会直接拦掉；
 * 2. 从公开页直连等于把 Key 交给任何人都能看到的请求，Key 一旦泄露，账单就是别人的。
 * 所以本站的做法是：页面只做三件事——拼好提示词、算好费用、把能直接跑的请求
 * 原样复制给你，你在方舟控制台 / 即梦里跑，或以后接自己的后端时再直连。
 * 没填 Key 时，一切照常：文案走内置草稿，生图只出提示词，不冒充已生成。
 */
(function (global) {
  'use strict';

  var ARK_BASE_URL = 'https://ark.cn-beijing.volces.com/api/v3';

  // Seedream 5.5：已核实，火山方舟模型 ID。
  var SEEDREAM_MODEL = 'doubao-seedream-5-5-261028';
  // 豆包文本模型 ID：不要编。请从你自己的火山方舟控制台复制
  // （控制台 → 在线推理 → 复制模型 ID），填进「模型设置」或直接改这里。
  // 本站不写死一个没核实过的 ID。
  var DOUBAO_TEXT_MODEL = '';

  var IMAGE_SIZES = ['1440x2560', '1024x1024', '2560x1440'];

  /** 口播稿提示词：选题 + 对标结构 → 豆包 */
  function buildScriptPrompt(topic, competitor) {
    var c = competitor || {};
    return '你是抖音 AI 工具类口播作者。选题：' + (topic || '未定') + '。'
      + '要求：先说结论，再给一个真实例子，最后给一个今天就能试的动作；'
      + '每句一段，方便拆分镜；不要编数字、不要编参数，没有核实的说法就删掉。'
      + (c.hook ? '对标钩子（换成自己的说法）：' + c.hook + '。' : '')
      + (c.structure ? '对标结构：' + c.structure + '。' : '')
      + (c.ending ? '对标结尾：' + c.ending + '。' : '');
  }

  /** 生图提示词：分镜口播 + 画面要求 → Seedream 5.5 */
  function buildImagePrompt(scene) {
    var s = scene || {};
    var base = (s.img || '').trim();
    if (base) return base;
    return '极简插画风，画面里不要任何文字。画面内容：' + (s.say || '代码知识讲解') + '。';
  }

  /** 生成一条能在终端直接跑的 curl 请求（只做展示，不在页面里发） */
  function buildCurlRequest(kind, model, prompt, apiKey) {
    var body = kind === 'image'
      ? { model: model, prompt: prompt, size: '1440x2560', response_format: 'url' }
      : { model: model, messages: [{ role: 'user', content: prompt }] };
    return 'curl ' + ARK_BASE_URL + (kind === 'image' ? '/images/generations' : '/chat/completions')
      + ' -H "Content-Type: application/json"'
      + ' -H "Authorization: Bearer ' + (apiKey ? '你的Ark-Key' : '你的Ark-Key') + '"'
      + " -d '" + JSON.stringify(body) + "'";
  }

  /** 生图费用：方舟按张计费，单价以控制台为准，这里不编数字 */
  function estimateImageCost(count) {
    return { count: count || 0, unit: '以火山方舟控制台单价为准', note: '本站不编单价，出图前请在控制台确认' };
  }

  global.vibe = global.vibe || {};
  global.vibe.models = global.vibe.models || {};
  global.vibe.models.ark = {
    baseUrl: ARK_BASE_URL,
    seedreamModel: SEEDREAM_MODEL,
    doubaoTextModel: DOUBAO_TEXT_MODEL,
    imageSizes: IMAGE_SIZES,
    buildScriptPrompt: buildScriptPrompt,
    buildImagePrompt: buildImagePrompt,
    buildCurlRequest: buildCurlRequest,
    estimateImageCost: estimateImageCost
  };
})(window);
