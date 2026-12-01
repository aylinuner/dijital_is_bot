// Read the player's own UI. Never change its timeline, locks or LMS records.
(() => {
  function inspect(document, visible, enabled) {
    const play = document.querySelector('#play-pause');
    if (!play || !document.querySelector('.slide-container')) return null;
    const slide = [...document.querySelectorAll('.slide[data-id]')].filter(visible).at(-1);
    const selected = document.querySelector('.cs-listitem.cs-selected[data-slide-title]');
    const title = selected?.getAttribute('data-slide-title') || '';
    const key = slide?.getAttribute('data-id') || selected?.getAttribute('data-ref') || title;
    const range = document.querySelector('#seek input[type="range"]');
    const value = range?.getAttribute('aria-valuetext')?.match(/([\d.,]+)\s*%/);
    const progress = value ? Number(value[1].replace(',', '.')) : null;
    const next = document.querySelector('#next');
    const audio = [...document.querySelectorAll('audio')].filter(e => !e.loop && !e.paused && !e.ended);
    const slideText = (slide?.innerText || '').replace(/\s+/g, ' ').trim();
    const question = /^(?:soru\s*\d|mini değerlendirme|son test|ön test)/i.test(title) ||
      Boolean(slide?.querySelector('[role="radio"],input[type="radio"]'));
    const details = !question && /açıklamaları görmek için.*(?:buton|düğme).*tıklay/i.test(slideText)
      ? [...slide.querySelectorAll('.slide-object-stategroup.cursor-hover')].filter(enabled).sort((a,b)=>{
          const ar=a.getBoundingClientRect(),br=b.getBoundingClientRect();
          return Math.abs(ar.top-br.top)>5 ? ar.top-br.top : ar.left-br.left;
        })
      : [];
    return {
      key, title, progress, next, question, audioPlaying: audio.length > 0,
      audioTime: audio.reduce((sum, e) => sum + e.currentTime, 0),
      details, play,
      complete: /^(?:tebrikler|eğitim tamamlandı|congratulations)[!.\s]*$/i.test(title) &&
        progress === 100 && !enabled(next) && !audio.length
    };
  }
  globalThis.educationStoryline = {inspect};
})();
