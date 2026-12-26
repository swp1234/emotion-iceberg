// The second tap of a double tap must not answer the next question or press what appears under the finger.
(function (options) {
  var last = null;
  document.addEventListener('click', function (e) {
    if (!e.isTrusted || !e.detail) return; // keyboard and scripts
    var quick = last && e.timeStamp - last.time < 400 && Math.abs(e.clientX - last.x) < 30 && Math.abs(e.clientY - last.y) < 30;
    if (quick && (e.target !== last.target || e.target.closest(options))) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    last = { time: e.timeStamp, x: e.clientX, y: e.clientY, target: e.target };
  }, true);
})('#options-grid .option-btn');
// Emotion Iceberg Reflection: authored prompts, not a diagnostic assessment.
(function() {
  'use strict';

  const SURFACE_ORDER = ['calm', 'cheerful', 'indifferent', 'confident'];
  const DEEP_ORDER = ['angry', 'passionate', 'lonely', 'sad', 'tender', 'anxious', 'fearful', 'confused', 'calm'];
  const TYPE_BY_DEEP = {
    angry: 'volcano', passionate: 'volcano', lonely: 'aurora', sad: 'aurora',
    tender: 'coral', anxious: 'coral', fearful: 'abyss', confused: 'fog', calm: 'crystal'
  };
  // Authored distance between what was shown and what was felt: 0-1 close, 2 different, 3 very different.
  // Each row follows DEEP_ORDER.
  const GAP = {
    calm: [3, 2, 2, 2, 1, 3, 3, 2, 0],
    cheerful: [3, 1, 3, 3, 1, 2, 3, 2, 1],
    indifferent: [2, 3, 2, 2, 3, 3, 3, 2, 1],
    confident: [2, 0, 3, 3, 1, 3, 3, 3, 1]
  };
  const DIFFERENT = 2;
  // Three scenarios with close people, three where ability is on the line.
  const CLOSE_PEOPLE = [0, 2, 6];
  const ABILITY = [1, 4, 9];
  const TOTAL_QUESTIONS = 10;
  // Kept in memory only: { question, surface, surfaceOption, deep, deepOption, gap }
  let picks = [];
  let pending = null;
  const emittedEvents = new Set();
  let currentQuestion = 0;
  let currentStep = 'surface';
  let isTransitioning = false;
  let hasCompleted = false;
  let lastResult = null;

  window.EmotionReflectionContract = Object.freeze({
    totalQuestions: TOTAL_QUESTIONS,
    selectionsPerQuestion: 2,
    surfaceOrder: [...SURFACE_ORDER],
    deepOrder: [...DEEP_ORDER],
    typeByDeep: { ...TYPE_BY_DEEP },
    gap: JSON.parse(JSON.stringify(GAP)),
    different: DIFFERENT,
    read: readAnswers
  });

  const $ = id => document.getElementById(id);
  const t = (key, fallback) => window.i18n?.t ? window.i18n.t(key, fallback) : (fallback || key);

  function trackOnce(name) {
    if (emittedEvents.has(name)) return;
    emittedEvents.add(name);
    if (typeof gtag === 'function') gtag('event', name);
  }

  function showScreen(id) {
    document.querySelectorAll('.screen').forEach(screen => screen.classList.remove('active'));
    const screen = $(id);
    if (!screen) return;
    screen.classList.add('active', 'screen-enter');
    setTimeout(() => screen.classList.remove('screen-enter'), 500);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function getOptions(index, layer) {
    return Array.from({ length: 4 }, (_, option) => ({
      text: t(`questions.q${index}.${layer}${option}.text`, `Option ${option + 1}`),
      emoji: t(`questions.q${index}.${layer}${option}.emoji`, ''),
      emotion: t(`questions.q${index}.${layer}${option}.emotion`, 'calm')
    }));
  }

  function resetAnswers() {
    currentQuestion = 0;
    currentStep = 'surface';
    picks = [];
    pending = null;
    isTransitioning = false;
    hasCompleted = false;
    lastResult = null;
  }

  function startReflection() {
    resetAnswers();
    showScreen('question-screen');
    renderQuestion();
    trackOnce('emotion_reflection_start');
  }

  function renderQuestion() {
    const scenario = t(`questions.q${currentQuestion}.scenario`, `Scenario ${currentQuestion + 1}`);
    const progress = ((currentQuestion * 2 + (currentStep === 'deep' ? 1 : 0)) / (TOTAL_QUESTIONS * 2)) * 100;
    $('progress-bar').style.width = `${progress}%`;
    $('question-counter').textContent = `${currentQuestion + 1} / ${TOTAL_QUESTIONS}`;
    $('question-text').textContent = scenario;

    const stepIndicator = $('step-indicator');
    stepIndicator.className = `step-indicator ${currentStep}`;
    stepIndicator.querySelector('.step-label').textContent = currentStep === 'surface'
      ? t('question.surfaceStep', 'Outward response')
      : t('question.deepStep', 'Inner response');
    const layerLabel = $('layer-label');
    layerLabel.className = `layer-label ${currentStep}`;
    $('layer-text').textContent = currentStep === 'surface'
      ? t('question.surfaceQ', 'Which response would you most likely show?')
      : t('question.deepQ', 'Which feeling word would you choose for yourself?');

    const options = getOptions(currentQuestion, currentStep);
    const grid = $('options-grid');
    grid.innerHTML = '';
    options.forEach((option, index) => {
      const button = document.createElement('button');
      button.className = 'option-btn';
      const emoji = document.createElement('span');
      emoji.className = 'option-emoji';
      emoji.textContent = option.emoji;
      const label = document.createElement('span');
      label.textContent = option.text;
      button.append(emoji, label);
      button.addEventListener('click', () => selectOption(option.emotion, index, button));
      grid.appendChild(button);
    });
    updateMiniIceberg();
  }

  function selectOption(emotion, option, button) {
    if (isTransitioning) return;
    isTransitioning = true;
    document.querySelectorAll('.option-btn').forEach(control => {
      control.disabled = true;
      control.classList.toggle('selected', control === button);
    });
    setTimeout(() => {
      if (currentStep === 'surface') {
        pending = { question: currentQuestion, surface: emotion, surfaceOption: option };
        currentStep = 'deep';
        isTransitioning = false;
        renderQuestion();
        return;
      }
      picks.push({ ...pending, deep: emotion, deepOption: option });
      pending = null;
      if (currentQuestion === 4) trackOnce('emotion_reflection_halfway');
      currentQuestion += 1;
      currentStep = 'surface';
      isTransitioning = false;
      if (currentQuestion >= TOTAL_QUESTIONS) showResult();
      else renderQuestion();
    }, 200);
  }

  function updateMiniIceberg() {
    const addDots = (container, values, startY, color) => {
      container.innerHTML = '';
      values.forEach((value, index) => {
        const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        dot.setAttribute('cx', 60 + (index % 5) * 20);
        dot.setAttribute('cy', startY + Math.floor(index / 5) * 12);
        dot.setAttribute('r', '3');
        dot.setAttribute('fill', color);
        dot.setAttribute('opacity', '0.7');
        container.appendChild(dot);
      });
    };
    addDots($('surface-tags'), pending ? [...picks, pending] : picks, 30, '#7ED6F5');
    addDots($('deep-tags'), picks, 75, '#2E86AB');
  }

  // Most frequent first. A tie goes to the word further from what was shown, then to the one picked first.
  function rank(list, key) {
    const found = new Map();
    list.forEach((pick, index) => {
      const item = found.get(pick[key]) || { emotion: pick[key], count: 0, gap: 0, first: index };
      item.count += 1;
      item.gap += pick.gap;
      found.set(pick[key], item);
    });
    return [...found.values()].sort((a, b) => b.count - a.count || b.gap - a.gap || a.first - b.first);
  }

  // First pick with the highest score.
  function best(list, score) {
    return list.reduce((top, pick) => (!top || score(pick) > score(top) ? pick : top), null);
  }

  // Pure: the same answers always give the same reading.
  function readAnswers(list) {
    const all = list.map(pick => ({ ...pick, gap: GAP[pick.surface][DEEP_ORDER.indexOf(pick.deep)] }));
    const deep = rank(all, 'deep');
    const surface = rank(all, 'surface');
    const [first, second] = deep;
    const tied = deep.filter(item => item.count === first.count).length;
    // One feeling repeats and every other came up once: there is no second feeling to pair it with.
    const solo = first.count > 1 && second.count === 1;
    const lead = tied > 2 ? 'many' : tied === 2 ? 'tie' : first.count - second.count === 1 ? 'close' : 'clear';
    const differs = pick => pick.gap >= DIFFERENT;
    const diff = all.filter(differs).length;
    const level = diff <= 3 ? 'low' : diff <= 6 ? 'some' : diff <= 8 ? 'often' : 'nearly';

    const far = best(all, pick => pick.gap * 10 + (pick.deep === first.emotion ? 2 : pick.deep === second.emotion ? 1 : 0));
    const near = best(all.filter(pick => !differs(pick)), pick => -pick.gap * 10 + (pick.surface === surface[0].emotion ? 1 : 0));
    const single = all.filter(pick => deep.find(item => item.emotion === pick.deep).count === 1);
    const odd = best(single.filter(pick => pick !== far && pick !== near), pick => pick.gap);

    const count = group => all.filter(pick => group.includes(pick.question) && differs(pick)).length;
    const close = count(CLOSE_PEOPLE);
    const task = count(ABILITY);
    const place = close > task ? 'close' : task > close ? 'task' : close >= 2 ? 'both' : 'neither';

    return {
      type: TYPE_BY_DEEP[first.emotion],
      topSurface: surface.slice(0, 3).map(item => item.emotion),
      topDeep: deep.slice(0, 3).map(item => item.emotion),
      lead, diff, level, far, near, odd, hasSingle: single.length > 0,
      solo,
      mix: solo ? 'solo' : [first.emotion, second.emotion].sort((a, b) => DEEP_ORDER.indexOf(a) - DEEP_ORDER.indexOf(b)).join('_'),
      deepCounts: deep.filter((item, index) => index < (solo ? 1 : 2) || item.count === first.count),
      surfaceCounts: surface.filter(item => item.count === surface[0].count),
      covered: rank(all.filter(pick => pick.surface === surface[0].emotion && differs(pick)), 'deep'),
      place, close, task, all
    };
  }

  function showResult() {
    lastResult = readAnswers(picks);
    hasCompleted = true;
    showScreen('result-screen');
    renderResult(lastResult);
    trackOnce('emotion_reflection_complete');
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  const word = emotion => t(`emotions.${emotion}`, emotion);

  function renderChips(id, items) {
    const list = $(id);
    list.replaceChildren(...items.map(item => {
      const chip = el('li', 'reading-chip', word(item.emotion));
      chip.append(' ', el('strong', '', String(item.count)));
      return chip;
    }));
    list.hidden = items.length === 0;
  }

  function answerRow(labelKey, emotion, text) {
    const row = el('div', 'reading-answer');
    row.append(el('dt', '', `${t(`reading.ui.${labelKey}`)} · ${word(emotion)}`), el('dd', '', text));
    return row;
  }

  // One scenario: what happened, what was shown, what was felt, and the authored reading of that pair.
  function renderMoment(id, pick, fallbackKey) {
    const box = $(id);
    if (!pick) {
      box.replaceChildren(el('p', 'reading-text', t(`reading.ui.${fallbackKey}`)));
      return;
    }
    const base = `questions.q${pick.question}`;
    const answers = el('dl', 'reading-answers');
    answers.append(
      answerRow('shown', pick.surface, t(`${base}.surface${pick.surfaceOption}.text`)),
      answerRow('felt', pick.deep, t(`${base}.deep${pick.deepOption}.text`))
    );
    box.replaceChildren(
      el('p', 'reading-scenario', t(`${base}.scenario`)),
      answers,
      el('p', 'reading-text', t(`reading.pair.${pick.surface}_${pick.deep}`))
    );
  }

  function renderResult(result) {
    $('result-type-name').textContent = t(`results.${result.type}.name`, result.type);
    $('result-type-desc').textContent = t(`results.${result.type}.desc`);
    $('result-narrative').textContent = t(`reading.mix.${result.mix}`);
    renderChips('reading-deep', result.deepCounts);
    $('reading-lead').hidden = result.solo;
    $('reading-lead').textContent = t(`reading.lead.${result.lead}`);
    $('reading-diff').textContent = `${result.diff} / ${TOTAL_QUESTIONS}`;
    $('reading-level').textContent = t(`reading.level.${result.level}`);

    renderMoment('reading-far', result.far);
    $('reading-say').textContent = t(`reading.say.q${result.far.question}_${result.far.deepOption}`);
    renderMoment('reading-near', result.near, 'nearNone');

    renderChips('reading-surface', result.surfaceCounts);
    $('reading-cover').textContent = result.covered.length
      ? t(`reading.cover.${result.topSurface[0]}`) : t('reading.ui.coverNone');
    renderChips('reading-covered', result.covered);

    $('reading-close').textContent = `${result.close} / ${CLOSE_PEOPLE.length}`;
    $('reading-task').textContent = `${result.task} / ${ABILITY.length}`;
    $('reading-place').textContent = t(`reading.place.${result.place}`);

    $('reading-odd-block').hidden = !result.odd && result.hasSingle;
    renderMoment('reading-odd', result.odd, 'oddNone');

    $('reading-all').replaceChildren(...result.all.map(pick => {
      const item = el('li', 'reading-item');
      const label = pick.gap < DIFFERENT ? 'g1' : pick.gap === DIFFERENT ? 'g2' : 'g3';
      item.append(
        el('p', 'reading-scenario', t(`questions.q${pick.question}.scenario`)),
        el('p', 'reading-choice', t(`questions.q${pick.question}.surface${pick.surfaceOption}.text`)),
        el('p', 'reading-choice', t(`questions.q${pick.question}.deep${pick.deepOption}.text`)),
        el('p', 'reading-pair', `${word(pick.surface)} → ${word(pick.deep)} · ${t(`reading.ui.${label}`)}`)
      );
      return item;
    }));
    placeResultTags(result);
  }

  function placeResultTags(result) {
    const surfacePositions = [{ x: 180, y: 103 }];
    const deepPositions = [{ x: 180, y: 220 }, { x: 180, y: 255 }, { x: 180, y: 290 }];
    const draw = (container, values, positions, className) => {
      container.innerHTML = '';
      values.forEach((emotion, index) => {
        const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        text.setAttribute('x', positions[index].x);
        text.setAttribute('y', positions[index].y);
        text.setAttribute('text-anchor', 'middle');
        text.setAttribute('class', `emotion-tag ${className}`);
        text.setAttribute('font-size', className === 'surface' ? '11' : '13');
        text.textContent = t(`emotions.${emotion}`, emotion);
        container.appendChild(text);
      });
    };
    draw($('result-surface-tags'), result.topSurface.slice(0, 1), surfacePositions, 'surface');
    draw($('result-deep-tags'), result.topDeep, deepPositions, 'deep');
  }

  async function shareReflection() {
    const data = {
      title: t('app.title', 'Emotion Iceberg Reflection'),
      text: t('share.text', 'Try this ten-scenario emotion-word reflection.'),
      url: 'https://dopabrain.com/emotion-iceberg/?lang=' + document.documentElement.lang
    };
    const status = $('share-status');
    try {
      if (navigator.share) await navigator.share(data);
      else if (!await SaveShare.copy(`${data.text} ${data.url}`)) return;
      else if (status) status.textContent = t('share.success', 'Link copied.');
      trackOnce('emotion_share_success');
    } catch (error) {
      if (error?.name !== 'AbortError' && status) status.textContent = t('share.unavailable', 'Sharing is unavailable.');
    }
  }

  function sanitizeUrl() {
    const url = new URL(location.href);
    const lang = url.searchParams.get('lang');
    const clean = new URL(url.origin + url.pathname);
    if (lang && ['ko','en','zh','hi','ru','ja','es','pt','id','tr','de','fr'].includes(lang)) clean.searchParams.set('lang', lang);
    if (url.hash && document.getElementById(url.hash.slice(1))) clean.hash = url.hash;
    if (clean.href !== url.href) history.replaceState(null, '', clean.pathname + clean.search + clean.hash);
  }

  function syncLocalizedActions() {
    const lang = window.i18n?.currentLang || 'en';
    $('next-emotion-action')?.setAttribute('href', `/portal/tools/emotion-regulation-planner.html?lang=${lang}&source=emotion_iceberg`);
    $('next-stress-check')?.setAttribute('href', `/stress-check/?lang=${lang}&source=emotion_iceberg`);
    $('next-attachment-style')?.setAttribute('href', `/attachment-style/?lang=${lang}&source=emotion_iceberg`);
    $('next-hsp-test')?.setAttribute('href', `/hsp-test/?lang=${lang}&source=emotion_iceberg`);
  }

  window.onLanguageChange = function() {
    window.i18n?.applyTranslations();
    syncLocalizedActions();
    if ($('question-screen')?.classList.contains('active') && !isTransitioning) renderQuestion();
    if (lastResult) renderResult(lastResult);
  };

  function init() {
    $('start-btn')?.addEventListener('click', startReflection);
    $('share-reflection')?.addEventListener('click', shareReflection);
    const trackCard = (id, eventName) => {
      const el = $(id);
      if (!el) return;
      el.addEventListener('click', () => {
        trackOnce(eventName);
        if (typeof gtag === 'function') {
          gtag('event', 'content_cta_click', {
            event_category: 'engagement',
            page_path: location.pathname,
            target_url: el.href,
            link_id: id
          });
        }
      });
    };
    trackCard('next-emotion-action', 'emotion_planner_click');
    trackCard('next-stress-check', 'emotion_stress_click');
    trackCard('next-attachment-style', 'emotion_attachment_click');
    trackCard('next-hsp-test', 'emotion_hsp_click');
    $('retry-btn')?.addEventListener('click', () => {
      if (!hasCompleted) return;
      trackOnce('emotion_reflection_retry');
      resetAnswers();
      $('reading-more').open = false;
      showScreen('start-screen');
    });

    const started = Date.now();
    const waitForI18n = setInterval(() => {
      if (window.i18n?.initialized || Date.now() - started > 2000) {
        clearInterval(waitForI18n);
        sanitizeUrl();
        syncLocalizedActions();
        const loader = $('app-loader');
        if (loader) {
          loader.classList.add('hidden');
          setTimeout(() => { loader.style.display = 'none'; }, 400);
        }
        document.body.dataset.emotionAppReady = 'true';
      }
    }, 50);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
