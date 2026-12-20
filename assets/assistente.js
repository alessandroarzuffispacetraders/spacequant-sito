/* =============================================================================
   SpaceQuant — l'assistente AI, scorrendo
   -----------------------------------------------------------------------------
   La sequenza delle schermate 09–14 della 1.4.1 (index.html, #assistente)
   vissuta come se si usasse l'app: si apre il pannello, la richiesta si scrive
   da sola, compaiono i passi dell'assistente e la prima conferma, la Strategia
   prende forma, la seconda conferma lancia il backtest, arrivano il resoconto
   e i risultati.

   Stessa regola delle altre scene del sito: ciò che si vede è FUNZIONE PURA
   della posizione di scorrimento. Nessun timer, nessuno stato che si accumula:
   risalendo, la sequenza torna indietro fotogramma per fotogramma.

   Come è fatta:
   - una «tela» di 1680×1050 punti, le misure della finestra delle schermate,
     inquadrata da una camera (un rettangolo della tela che riempie lo
     schermo). Su telefono la camera si avvicina a dove succede qualcosa;
   - sotto, le schermate vere, solo ritagliate (tools/immagini-app.py);
   - sopra, il pannello dell'assistente ricreato in HTML con le misure delle
     schermate 09, 10 e 11. Il resoconto (schermata 12) NON è ricreato: inizia
     a metà frase e andrebbe inventato. Si scopre dall'alto in basso dal
     ritaglio vero del pannello;
   - la chat scorre come quella dell'app: il contenuto si allinea in basso
     appena supera l'altezza disponibile. È un conto, non uno scorrimento vero.

   Su telefono (classe `ai-tel`, decisa QUI e seguita dal CSS: una soglia
   sola) si «entra» nell'app: fondo scuro, schermo da bordo a bordo e più
   alto, sempre orizzontale; una barra a sei segmenti che si riempie
   scorrendo; la camera percorre grafico, codice e risultati invece di
   allontanarsi sull'app intera, e a ogni clic fa un piccolo scatto in
   avanti. Anche tutto questo è funzione dello scorrimento.

   Con animazioni ridotte, o senza JavaScript, la sezione resta statica: i
   sei passi in colonna, ciascuno con la sua schermata.
   ============================================================================= */

(function () {
  'use strict';

  const sec = document.getElementById('assistente');
  if (!sec) return;
  const track = document.getElementById('ai-track');
  const stage = track && track.querySelector('.ai-stage');
  const screen = document.getElementById('ai-screen');
  const tela = document.getElementById('ai-canvas');
  if (!track || !stage || !screen || !tela) return;

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

  const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
  const lerp  = (a, b, t) => a + (b - a) * t;
  const norm  = (v, a, b) => clamp((v - a) / (b - a), 0, 1);
  const easeOut   = t => 1 - Math.pow(1 - t, 3);
  const easeInOut = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

  const W = 1680, H = 1050, RAPPORTO = W / H;

  /* Dove comincia ciascuno dei sei passi, sulla corsa da 0 a 1. */
  const INIZI = [0, 0.12, 0.40, 0.58, 0.74, 0.87];

  /* --- i pezzi --------------------------------------------------------- */
  const passi = Array.from(sec.querySelectorAll('.ai-step'));
  const puntini = Array.from(sec.querySelectorAll('.ai-dots i'));
  const S = {};                                   // strati: le schermate
  tela.querySelectorAll('[data-l]').forEach(n => { S[n.dataset.l] = n; });
  const aip = document.getElementById('aip');
  const benvenuto = document.getElementById('aip-welcome');
  const flusso = document.getElementById('aip-flow');
  const campo = document.getElementById('aip-input');
  const scritto = document.getElementById('aip-typed');
  const area = campo.querySelector('.aip-ta');
  const segnaposto = campo.querySelector('.aip-ph');
  const invia = campo.querySelector('.aip-send');
  const ferma = campo.querySelector('.aip-stop');
  const cursore = document.getElementById('ai-cursor');
  const anello = cursore.querySelector('.ai-ring');
  const K = {};
  flusso.querySelectorAll('[data-k]').forEach(n => { K[n.dataset.k] = n; });

  /* La richiesta: è il testo del fumetto, riga per riga, ricomposto. */
  const RICHIESTA = Array.from(K.bubble.children).map(s => s.textContent).join(' ');

  /* --- la chat ----------------------------------------------------------
     Posizioni in punti dal bordo interno del pannello (schermata 10, dove il
     contenuto non è ancora scorso). Ogni voce: chiave, alto, altezza, quando
     compare. Le righe dei passi stanno a 27,75 punti l'una dall'altra. */
  const VOCI = [['bubble', 61, 219, 0.292], ['who', 290, 16, 0.312]];
  for (let i = 0; i < 9; i++) VOCI.push(['r' + i, 312 + 27.75 * i, 20, 0.318 + i * 0.0046]);
  VOCI.push(['card1', 563, 242, 0.364], ['pill1', 794, 26, 0.368],
            ['crea', 807, 20, 0.405], ['nav', 836.5, 28, 0.412], ['wait', 873.5, 20, 0.425],
            ['card2', 904.5, 181, 0.515], ['pill2', 1074.5, 26, 0.52]);
  VOCI.forEach(v => { if (K[v[0]]) K[v[0]].style.top = v[1] + 'px'; });

  const OK1 = 0.398, OK2 = 0.562;                 // le due conferme
  const FONDO_CHAT = 865.5;                       // fin dove si vede la chat

  /* --- il cursore: tappe e clic (punti della tela) ---------------------- */
  const TAPPE = [
    [0.000, 760, 640], [0.020, 760, 640],
    [0.058, 1145, 31], [0.076, 1145, 31],         // l'icona dell'assistente
    [0.118, 1420, 905], [0.270, 1420, 905],       // il campo di testo
    [0.284, 1633, 971], [0.300, 1633, 971],       // invio
    [0.345, 1540, 690],
    [0.386, 1597, 792], [0.412, 1597, 792],       // Conferma
    [0.470, 1120, 610], [0.520, 1480, 760],
    [0.553, 1597, 838.5], [0.600, 1597, 838.5],   // Conferma del backtest
  ];
  const CLIC = [[0.065, 1145, 31], [0.135, 1420, 905], [0.290, 1633, 971],
                [0.395, 1597, 792], [0.559, 1597, 838.5]];

  function lungo(tappe, t) {
    if (t <= tappe[0][0]) return tappe[0];
    for (let i = 1; i < tappe.length; i++) {
      const a = tappe[i - 1], b = tappe[i];
      if (t <= b[0]) {
        const e = b[4] ? norm(t, a[0], b[0]) : easeInOut(norm(t, a[0], b[0]));
        const o = [t];
        for (let j = 1; j < a.length && j < 4; j++) o.push(lerp(a[j], b[j], e));
        return o;
      }
    }
    return tappe[tappe.length - 1];
  }

  /* --- la camera --------------------------------------------------------
     [t, centro x, centro y, larghezza inquadrata, lineare?]. L'altezza segue
     dal rapporto dello schermo: 16:10 su computer, più alto su telefono (dove
     l'app intera ha sopra e sotto il buio del fondo). Due copioni: schermo
     largo (computer e tablet) e telefono, dove l'inquadratura è vicina, si
     muove anche nelle pause e insegue la parte che cambia. Coordinate delle
     schermate 11, 13 e 14 misurate sulle immagini. */
  const LARGO = [
    [0.000, 840, 525, 1680], [0.085, 840, 525, 1680],
    [0.125, 1250, 781, 860], [0.295, 1250, 781, 860],     // il campo
    [0.315, 1250, 269, 860], [0.345, 1250, 269, 860],     // la richiesta, i passi
    [0.370, 1250, 781, 860], [0.405, 1250, 781, 860],     // la conferma
    [0.440, 840, 525, 1680], [0.500, 840, 525, 1680],     // la Strategia
    [0.530, 1250, 781, 860], [0.585, 1250, 781, 860],     // la seconda conferma
    [0.600, 1250, 269, 860], [0.700, 1250, 781, 860, 1],  // il resoconto
    [0.735, 840, 525, 1680], [0.775, 840, 525, 1680],
    [0.810, 1290, 560, 820], [0.875, 1290, 560, 820],     // lordo e netto
    [0.900, 840, 525, 1680], [0.930, 840, 525, 1680],
    [0.975, 840, 500, 1560], [1.000, 840, 500, 1560],     // equity e rendimenti
  ];
  const STRETTO = [
    [0.000, 840, 525, 1680], [0.022, 840, 525, 1680],
    [0.060, 1120, 150, 760], [0.074, 1150, 150, 700],     // verso l'icona ✦
    [0.100, 1458, 420, 440], [0.112, 1458, 430, 440],     // «Su cosa lavoriamo?»
    [0.128, 1458, 880, 440], [0.295, 1458, 900, 400, 1],  // la richiesta, e la camera si avvicina
    [0.312, 1458, 190, 440], [0.332, 1458, 190, 440],     // il fumetto, i passi
    [0.356, 1458, 440, 440], [0.372, 1458, 705, 440], [0.405, 1458, 705, 440],  // la conferma
    [0.432, 840, 525, 1680],                              // la Strategia compare
    [0.452, 360, 640, 580], [0.480, 450, 540, 560, 1],    // il grafico, lungo i trade
    [0.505, 960, 430, 560], [0.515, 960, 440, 560],       // il codice
    [0.535, 1458, 790, 440], [0.585, 1458, 790, 440],     // la seconda conferma
    [0.600, 1458, 160, 440], [0.700, 1458, 840, 440, 1],  // il resoconto si scopre
    [0.735, 840, 525, 1680], [0.765, 840, 525, 1680],
    [0.795, 1268, 470, 520], [0.865, 1268, 690, 520, 1],  // sintesi → lordo e netto → metriche
    [0.895, 840, 525, 1680], [0.912, 840, 525, 1680],
    [0.935, 420, 390, 620], [0.968, 1240, 390, 620, 1],   // la curva, da sinistra a destra
    [0.992, 1240, 620, 620], [1.000, 1240, 620, 620],     // i rendimenti per trimestre e anno
  ];

  /* Lo scatto del clic, solo su telefono: la camera si avvicina un attimo e
     torna. È una funzione del punto della corsa, non un'animazione a tempo. */
  function colpo(t) {
    let m = 0;
    for (const [tc] of CLIC) {
      const u = norm(t, tc - 0.003, tc + 0.014);
      if (u > 0 && u < 1) m = Math.max(m, Math.sin(Math.PI * u));
    }
    return m;
  }

  let larghezza = 0, stretto = false, alto = 62, corsa = 1, rapporto = RAPPORTO;

  function misura() {
    const tel = window.innerWidth < 640;            // l'unica soglia: il CSS segue la classe
    sec.classList.toggle('ai-tel', tel);
    if (!tel) passi.forEach(li => { li.style.opacity = ''; li.style.transform = ''; });
    larghezza = screen.clientWidth || 1;
    stretto = tel;
    rapporto = tel ? larghezza / (screen.clientHeight || larghezza / RAPPORTO) : RAPPORTO;
    alto = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h')) || 62;
    corsa = Math.max(1, track.offsetHeight - stage.offsetHeight);
  }

  function progresso() {
    return clamp((alto - track.getBoundingClientRect().top) / corsa, 0, 1);
  }

  /* --- un fotogramma ---------------------------------------------------- */
  let ultimoTesto = null;

  function fotogramma(t) {
    /* la camera */
    const c = lungo(stretto ? STRETTO : LARGO, t);
    const w = stretto ? c[3] * (1 - 0.05 * colpo(t)) : c[3];
    const h = w / rapporto;
    const x0 = clamp(c[1] - w / 2, 0, W - w);
    const y0 = h >= H ? (H - h) / 2 : clamp(c[2] - h / 2, 0, H - h);   // più alta della tela: al centro
    const k = larghezza / w;
    tela.style.transform = 'scale(' + k.toFixed(5) + ') translate(' + (-x0).toFixed(2) + 'px,' + (-y0).toFixed(2) + 'px)';

    /* le schermate */
    S.vuota.style.opacity = 1;
    S.strategia.style.opacity = norm(t, 0.41, 0.44).toFixed(3);
    S.resoconto.style.opacity = norm(t, 0.585, 0.62).toFixed(3);
    S.risultati.style.opacity = norm(t, 0.745, 0.775).toFixed(3);
    S.equity.style.opacity = norm(t, 0.875, 0.905).toFixed(3);

    /* il pannello: entra da destra, esce quando sotto c'è la schermata 12,
       che lo mostra identico */
    const dentro = easeOut(norm(t, 0.068, 0.10));
    const via = norm(t, 0.715, 0.73);
    aip.style.opacity = (dentro * (1 - via)).toFixed(3);
    aip.style.transform = 'translateX(' + ((1 - dentro) * 36).toFixed(1) + 'px)';
    aip.style.visibility = dentro * (1 - via) > 0 ? 'visible' : 'hidden';

    benvenuto.style.opacity = (1 - norm(t, 0.289, 0.297)).toFixed(3);
    aip.classList.toggle('aip-nuova', t < 0.29);   // «nuova chat» acceso solo a chat vuota

    /* il campo di testo: la richiesta si scrive, poi parte */
    const inviato = t >= 0.29;
    const n = inviato ? 0 : Math.round(RICHIESTA.length * norm(t, 0.15, 0.272));
    const testo = RICHIESTA.slice(0, n);
    if (testo !== ultimoTesto) { scritto.textContent = testo; ultimoTesto = testo; }
    campo.classList.toggle('aip-scrive', t >= 0.14 && !inviato);
    segnaposto.style.visibility = (n === 0 && !(t >= 0.14 && !inviato)) ? 'visible' : 'hidden';
    const righe = n ? clamp(Math.round(scritto.offsetHeight / 20), 1, 6) : 1;
    campo.style.height = (116 + 20 * (righe - 1)) + 'px';
    area.style.height = (20 * righe) + 'px';
    area.scrollTop = area.scrollHeight;
    const lavora = t >= 0.29 && t < 0.70;
    invia.style.visibility = lavora ? 'hidden' : 'visible';
    ferma.style.visibility = lavora ? 'visible' : 'hidden';

    /* la chat */
    K.card1.classList.toggle('aip-confermata', t >= OK1);
    K.card2.classList.toggle('aip-confermata', t >= OK2);
    let fondo = 0;
    for (const [chiave, su, alt, quando] of VOCI) {
      const el = K[chiave];
      let v = easeOut(norm(t, quando, quando + 0.006));
      if ((chiave === 'pill1' && t >= OK1) || (chiave === 'pill2' && t >= OK2)) v = 0;
      el.style.opacity = v.toFixed(3);
      el.style.transform = v < 1 ? 'translateY(' + ((1 - v) * 6).toFixed(1) + 'px)' : '';
      if (v > 0) {
        const altezza = chiave === 'card1' && t >= OK1 ? 235
                      : chiave === 'card2' && t >= OK2 ? 174 : alt;
        fondo = Math.max(fondo, su + altezza * v);
      }
    }
    const scorso = Math.min(0, FONDO_CHAT - fondo);
    flusso.style.transform = 'translateY(' + scorso.toFixed(1) + 'px)';
    flusso.style.opacity = (1 - norm(t, 0.585, 0.605)).toFixed(3);

    /* i pulsanti premuti nel momento del clic */
    K.yes1.classList.toggle('aip-premuto', t >= 0.393 && t < OK1);
    K.yes2.classList.toggle('aip-premuto', t >= 0.557 && t < OK2);

    /* il resoconto vero, che si scopre dall'alto in basso */
    const r = norm(t, 0.60, 0.70);
    const p = S.pannello;
    p.style.opacity = t >= 0.60 ? (1 - via).toFixed(3) : 0;
    const bordo = 46 + r * 881;
    const maschera = 'linear-gradient(to bottom, #000 0, #000 ' + (bordo - 60).toFixed(1) + 'px, transparent ' + bordo.toFixed(1) + 'px)';
    p.style.webkitMaskImage = maschera;
    p.style.maskImage = maschera;

    /* il cursore */
    const q = lungo(TAPPE, t);
    const visto = norm(t, 0.0, 0.015) * (1 - norm(t, 0.575, 0.59));
    cursore.style.opacity = visto.toFixed(3);
    cursore.style.transform = 'translate(' + q[1].toFixed(1) + 'px,' + q[2].toFixed(1) + 'px)';
    let a = 0, sc = 1;
    for (const [tc] of CLIC) {
      const u = norm(t, tc, tc + 0.018);
      if (u > 0 && u < 1) { a = 1 - u; sc = lerp(0.3, 1.6, easeOut(u)); }
    }
    anello.style.opacity = a.toFixed(3);
    anello.style.transform = 'scale(' + sc.toFixed(3) + ')';

    /* il passo in corso */
    let attivo = 0;
    for (let i = 0; i < INIZI.length; i++) if (t >= INIZI[i]) attivo = i;
    passi.forEach((li, i) => {
      li.classList.toggle('on', i === attivo);
      if (i === attivo) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
    });
    puntini.forEach((d, i) => {
      d.classList.toggle('on', i === attivo);
      d.style.setProperty('--f', norm(t, INIZI[i], i + 1 < INIZI.length ? INIZI[i + 1] : 1).toFixed(4));
    });

    /* su telefono le didascalie si passano il posto scorrendo: quella che
       finisce sale e svanisce, la nuova arriva da sotto */
    if (stretto) passi.forEach((li, i) => {
      const a = INIZI[i], b = i + 1 < INIZI.length ? INIZI[i + 1] : 2;
      const entra = i === 0 ? 1 : easeOut(norm(t, a, a + 0.012));
      const esce = norm(t, b - 0.010, b);
      li.style.opacity = (entra * (1 - esce)).toFixed(3);
      li.style.transform = 'translateY(' + ((1 - entra) * 14 - esce * 14).toFixed(1) + 'px)';
    });
  }

  /* --- telefono: lo schermo entra inclinato e si raddrizza --------------- */
  function ingresso() {
    if (!stretto) { screen.style.transform = ''; return; }
    const top = stage.getBoundingClientRect().top;
    const e = easeOut(norm(window.innerHeight - top, 0, window.innerHeight - alto));
    screen.style.transform = e < 1
      ? 'perspective(900px) rotateX(' + ((1 - e) * 16).toFixed(2) + 'deg) scale(' + (0.88 + 0.12 * e).toFixed(4) + ')'
      : '';
  }

  /* --- i passi si cliccano: portano all'inizio del loro tratto ---------- */
  function vaiAl(i) {
    const su = track.getBoundingClientRect().top + window.scrollY - alto;
    const dove = su + (i ? INIZI[i] + 0.012 : 0) * corsa;
    window.scrollTo({ top: Math.round(dove), behavior: reduced.matches ? 'auto' : 'smooth' });
  }
  passi.forEach((li, i) => {
    li.addEventListener('click', () => { if (sec.classList.contains('ai-on')) vaiAl(i); });
    li.addEventListener('keydown', e => {
      if (!sec.classList.contains('ai-on')) return;
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); vaiAl(i); }
    });
  });

  /* --- il giro ---------------------------------------------------------- */
  function modo() {
    const anima = !reduced.matches;
    sec.classList.toggle('ai-on', anima);
    if (!anima) {
      sec.classList.remove('ai-tel');
      screen.style.transform = '';
      passi.forEach(li => { li.style.opacity = ''; li.style.transform = ''; });
    }
    passi.forEach(li => {
      if (anima) { li.tabIndex = 0; li.setAttribute('role', 'button'); }
      else { li.removeAttribute('tabindex'); li.removeAttribute('role'); li.removeAttribute('aria-current'); }
    });
    return anima;
  }

  let inCoda = false;
  function giro() {
    inCoda = false;
    if (!sec.classList.contains('ai-on')) return;
    fotogramma(progresso());
    ingresso();
  }
  function chiedi() {
    if (inCoda) return;
    inCoda = true;
    requestAnimationFrame(giro);
  }

  function tutto() {
    if (modo()) { misura(); giro(); }
  }

  window.addEventListener('scroll', chiedi, { passive: true });
  window.addEventListener('resize', function () { if (sec.classList.contains('ai-on')) { misura(); chiedi(); } });
  reduced.addEventListener('change', tutto);
  document.addEventListener('sq:langchange', function () { if (sec.classList.contains('ai-on')) { misura(); chiedi(); } });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', tutto);
  else tutto();
  window.addEventListener('load', function () { if (sec.classList.contains('ai-on')) { misura(); chiedi(); } });
})();
