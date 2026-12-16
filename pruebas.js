// Pruebas del repaso espaciado. Se corren con:  node pruebas.js
const assert = require('assert');
const S = require('./srs.js');

let ok = 0;
function prueba(nombre, fn) {
  try { fn(); ok++; console.log('  ✔ ' + nombre); }
  catch (e) { console.error('  ✘ ' + nombre + '\n    ' + e.message); process.exitCode = 1; }
}

const H = '2026-11-24';
const cards = Array.from({ length: 26 }, (_, i) => ({ id: 's' + (i + 1), pt: 'pt' + i, es: 'es' + i, note: '', deck: 'Falsos amigos' }));

console.log('Fechas');
prueba('sumar días cruza el mes', () => assert.strictEqual(S.sumarDias('2026-11-30', 1), '2026-12-01'));
prueba('días hasta el viaje', () => assert.strictEqual(S.diasEntre(H, '2026-12-22'), 28));

console.log('Calificar');
prueba('"No la sabía" vuelve hoy', () => {
  const p = S.calificar(S.progresoNuevo(), 0, H);
  assert.strictEqual(p.due, H); assert.strictEqual(p.interval, 0); assert.strictEqual(p.state, 'learning');
});
prueba('"Más o menos" en nueva → mañana', () => {
  const p = S.calificar(S.progresoNuevo(), 1, H);
  assert.strictEqual(p.due, '2026-11-25'); assert.strictEqual(p.interval, 1);
});
prueba('"La sabía" en nueva → 3 días', () => {
  const p = S.calificar(S.progresoNuevo(), 2, H);
  assert.strictEqual(p.interval, 3); assert.strictEqual(p.due, '2026-11-27');
});
prueba('"La sabía" después de fallarla → mañana', () => {
  let p = S.calificar(S.progresoNuevo(), 0, H);
  p = S.calificar(p, 2, H);
  assert.strictEqual(p.interval, 1);
});
prueba('acertar seguido hace crecer el intervalo', () => {
  let p = S.calificar(S.progresoNuevo(), 2, H); // 3
  p = S.calificar(p, 2, p.due);                 // ~8
  const antes = p.interval;
  p = S.calificar(p, 2, p.due);
  assert.ok(antes > 3 && p.interval > antes, `intervalos ${antes} → ${p.interval}`);
});
prueba('fallar una de repaso cuenta como olvido y baja la facilidad', () => {
  let p = S.calificar(S.progresoNuevo(), 2, H);
  const ease = p.ease;
  p = S.calificar(p, 0, p.due);
  assert.strictEqual(p.lapses, 1); assert.ok(p.ease < ease);
});
prueba('la facilidad nunca baja de 1.3', () => {
  let p = S.progresoNuevo();
  for (let i = 0; i < 20; i++) p = S.calificar(p, 0, H);
  assert.strictEqual(p.ease, 1.3);
});

console.log('Sesión del día');
prueba('día 1: 15 nuevas, todas portugués → español', () => {
  const c = S.armarCola(cards, {}, { fecha: H, limiteNuevas: 15, nuevasHoy: 0 });
  assert.strictEqual(c.nuevas.length, 15); assert.strictEqual(c.repasos.length, 0);
  assert.ok(c.nuevas.every(i => i.dir === 'pt-es'));
});
prueba('respeta las nuevas ya hechas hoy', () => {
  const c = S.armarCola(cards, {}, { fecha: H, limiteNuevas: 15, nuevasHoy: 10 });
  assert.strictEqual(c.nuevas.length, 5);
});
prueba('español → portugués aparece recién otro día', () => {
  const prog = {};
  cards.forEach(c => { prog[S.clave(c.id, 'pt-es')] = S.calificar(S.progresoNuevo(), 2, H); });
  const mismoDia = S.armarCola(cards, prog, { fecha: H, limiteNuevas: 15, nuevasHoy: 0 });
  assert.strictEqual(mismoDia.nuevas.length, 0);
  const otroDia = S.armarCola(cards, prog, { fecha: '2026-11-25', limiteNuevas: 15, nuevasHoy: 0 });
  assert.strictEqual(otroDia.nuevas.length, 15);
  assert.ok(otroDia.nuevas.every(i => i.dir === 'es-pt'));
});
prueba('incluye todos los repasos vencidos, sin límite', () => {
  const prog = {};
  cards.forEach(c => { prog[S.clave(c.id, 'pt-es')] = S.calificar(S.progresoNuevo(), 1, H); });
  const c = S.armarCola(cards, prog, { fecha: '2026-11-26', limiteNuevas: 15, nuevasHoy: 0 });
  assert.strictEqual(c.repasos.length, 26);
  // y no mete la otra dirección de una tarjeta que ya está en repaso
  assert.strictEqual(c.nuevas.length, 0);
});
prueba('solo una dirección (es-pt) no espera a la otra', () => {
  const c = S.armarCola(cards, {}, { fecha: H, dirs: ['es-pt'], limiteNuevas: 15, nuevasHoy: 0 });
  assert.strictEqual(c.nuevas.length, 15); assert.ok(c.nuevas.every(i => i.dir === 'es-pt'));
});
prueba('filtra por mazo', () => {
  const mix = cards.concat([{ id: 'x1', pt: 'oi', es: 'hola', note: '', deck: 'Saludos' }]);
  const c = S.armarCola(mix, {}, { fecha: H, limiteNuevas: 15, nuevasHoy: 0, mazo: 'Saludos' });
  assert.strictEqual(c.nuevas.length, 1);
});

console.log('Práctica libre');
prueba('practica solo tarjetas ya vistas, hasta 15', () => {
  const prog = {};
  cards.slice(0, 20).forEach(c => { prog[S.clave(c.id, 'pt-es')] = S.calificar(S.progresoNuevo(), 2, H); });
  const p = S.armarPractica(cards, prog, { cantidad: 15 });
  assert.strictEqual(p.length, 15);
  assert.ok(p.every(i => prog[S.clave(i.card.id, i.dir)]));
});
prueba('primero las que más te cuestan', () => {
  const prog = {};
  cards.forEach(c => { prog[S.clave(c.id, 'pt-es')] = S.calificar(S.progresoNuevo(), 2, H); });
  let dificil = S.calificar(S.progresoNuevo(), 2, H);
  for (let i = 0; i < 4; i++) dificil = S.calificar(dificil, 0, H);
  prog['s7:pt-es'] = dificil;
  for (let i = 0; i < 20; i++) {
    assert.ok(S.armarPractica(cards, prog, { cantidad: 3 }).some(x => x.card.id === 's7'));
  }
});
prueba('una sola dirección por tarjeta', () => {
  const prog = {};
  cards.forEach(c => S.DIRS.forEach(d => { prog[S.clave(c.id, d)] = S.calificar(S.progresoNuevo(), 1, H); }));
  const p = S.armarPractica(cards, prog, { cantidad: 26 });
  assert.strictEqual(new Set(p.map(i => i.card.id)).size, p.length);
});
prueba('sin nada visto usa tarjetas en portugués → español', () => {
  const p = S.armarPractica(cards, {}, { cantidad: 15 });
  assert.strictEqual(p.length, 15); assert.ok(p.every(i => i.dir === 'pt-es'));
});
prueba('no modifica el progreso', () => {
  const prog = { 's1:pt-es': S.calificar(S.progresoNuevo(), 2, H) };
  const copia = JSON.stringify(prog);
  S.armarPractica(cards, prog, { cantidad: 15 });
  assert.strictEqual(JSON.stringify(prog), copia);
});

console.log('Sincronización (combinar dos aparatos)');
const semilla = cards.map((c, i) => Object.assign({}, c, { created: i }));
const propias = Array.from({ length: 15 }, (_, i) => ({ id: 'c' + i, pt: 'propia' + i, es: 'mía' + i, note: '', deck: 'Falsos amigos', created: 1000 + i, mod: 5000 + i }));
prueba('celu con 41 + compu con 26 → 41, sin perder nada', () => {
  const celu = { cards: semilla.concat(propias), progress: { 's1:pt-es': Object.assign(S.calificar(S.progresoNuevo(), 2, H), { ts: 100 }) }, days: [H], log: { [H]: { nuevas: 15, repasos: 0, extra: 0 } } };
  const compu = { cards: semilla, progress: {}, days: [], log: {} };
  const r = S.combinarDatos(celu, compu);
  assert.strictEqual(r.cards.length, 41);
  assert.ok(r.progress['s1:pt-es']); assert.deepStrictEqual(r.days, [H]);
  assert.strictEqual(r.log[H].nuevas, 15);
});
prueba('da lo mismo el orden', () => {
  const a = { cards: semilla.slice(0, 10).concat(propias.slice(0, 3)), progress: { 's2:pt-es': { state: 'review', ts: 5, reps: 1 } }, days: ['2026-11-20'] };
  const b = { cards: semilla.slice(5), progress: { 's2:pt-es': { state: 'review', ts: 9, reps: 2 } }, days: [H] };
  assert.strictEqual(JSON.stringify(S.combinarDatos(a, b)), JSON.stringify(S.combinarDatos(b, a)));
});
prueba('combinar dos veces da lo mismo', () => {
  const a = { cards: semilla.concat(propias), progress: {}, days: [H] };
  const r1 = S.combinarDatos(a, { cards: semilla });
  assert.strictEqual(JSON.stringify(S.combinarDatos(r1, r1)), JSON.stringify(r1));
});
prueba('gana el repaso más reciente', () => {
  const viejo = { state: 'review', interval: 3, ts: 100, last: '2026-11-20' };
  const nuevo = { state: 'review', interval: 8, ts: 200, last: '2026-11-24' };
  assert.strictEqual(S.combinarDatos({ cards: semilla, progress: { 's1:pt-es': viejo } }, { cards: semilla, progress: { 's1:pt-es': nuevo } }).progress['s1:pt-es'].interval, 8);
});
prueba('gana la edición más nueva de una tarjeta', () => {
  const v1 = Object.assign({}, semilla[0], { es: 'raro', mod: 10 });
  const v2 = Object.assign({}, semilla[0], { es: 'extraño', mod: 20 });
  assert.strictEqual(S.combinarDatos({ cards: [v1] }, { cards: [v2] }).cards[0].es, 'extraño');
});
prueba('una tarjeta borrada en un aparato no vuelve desde el otro', () => {
  const a = { cards: semilla.slice(1), borradas: { s1: 300 }, progress: {} };
  const b = { cards: semilla, progress: { 's1:pt-es': { state: 'review', ts: 50 } } };
  const r = S.combinarDatos(a, b);
  assert.ok(!r.cards.some(c => c.id === 's1')); assert.ok(!r.progress['s1:pt-es']);
  assert.strictEqual(r.cards.length, 25);
});
prueba('la misma tarjeta cargada en los dos (ids distintos) queda una sola', () => {
  const x = { id: 'cA', pt: 'Saudade', es: 'nostalgia', deck: 'Extra', created: 1 };
  const y = { id: 'cB', pt: 'saudade', es: 'nostalgia', deck: 'Extra', created: 2 };
  const r = S.combinarDatos({ cards: [x], progress: {} }, { cards: [y], progress: { 'cB:pt-es': { state: 'review', reps: 3, ts: 1 } } });
  assert.strictEqual(r.cards.length, 1); assert.strictEqual(r.cards[0].id, 'cB');
});
prueba('reiniciar el progreso en un aparato no lo resucita desde el otro', () => {
  const reinicio = new Date(2026, 10, 20, 12).getTime();
  const a = { cards: semilla, progress: {}, days: [], reinicio };
  const b = { cards: semilla, progress: { 's1:pt-es': { state: 'review', ts: reinicio - 1000 }, 's2:pt-es': { state: 'review', ts: reinicio + 1000 } }, days: ['2026-11-10', '2026-11-21'] };
  const r = S.combinarDatos(a, b);
  assert.ok(!r.progress['s1:pt-es']); assert.ok(r.progress['s2:pt-es']);
  assert.deepStrictEqual(r.days, ['2026-11-21']);
});
prueba('nube vacía (primera vez) no rompe nada', () => {
  const r = S.combinarDatos({ cards: semilla, progress: {}, days: [H] }, null);
  assert.strictEqual(r.cards.length, 26);
});

console.log('Catálogo de mazos');
global.self = global.self || {};
require('./catalogo.js');
const CAT = S.parsearCatalogo(self.CATALOGO);
const VER = self.CATALOGO_VERSION, QUIT = self.CATALOGO_QUITADAS, SEP = self.CATALOGO_SEPARADAS || {}, ANT = self.CATALOGO_ANTERIORES || [];
const aplicar = d => S.aplicarCatalogo(JSON.parse(JSON.stringify(d)), CAT, VER, QUIT, SEP, ANT);
prueba('todas las tarjetas tienen id único, mazo y ejemplo con traducción', () => {
  assert.ok(CAT.length >= 100, 'tarjetas: ' + CAT.length);
  assert.strictEqual(new Set(CAT.map(c => c.id)).size, CAT.length);
  const faltan = CAT.filter(c => !c.deck || !c.ex || !c.exEs).map(c => c.id);
  assert.deepStrictEqual(faltan, []);
});
prueba('no se repite ninguna palabra en portugués', () => {
  const pts = CAT.map(c => c.pt.toLowerCase());
  assert.strictEqual(new Set(pts).size, pts.length);
});
prueba('los ids viejos del mazo inicial siguen siendo los mismos', () => {
  const porId = Object.fromEntries(CAT.map(c => [c.id, c.pt]));
  assert.strictEqual(porId.s1, 'esquisito'); assert.strictEqual(porId.s24, 'mala'); assert.strictEqual(porId.s26, 'legal');
  assert.ok(!porId.s17 && !porId.s25);
});
prueba('instalación nueva: todas las del catálogo', () => {
  const e = aplicar({ cards: [], progress: {} });
  assert.strictEqual(e.cards.length, CAT.length);
});
prueba('datos viejos: conserva el progreso y agrega lo nuevo', () => {
  const viejos = { cards: [{ id: 's1', pt: 'esquisito', es: 'raro', note: '', deck: 'Falsos amigos', created: 0, mod: 0 }], progress: { 's1:pt-es': { state: 'review', due: '2026-11-30', interval: 3, ts: 5 } } };
  const e = aplicar(viejos);
  assert.strictEqual(e.cards.length, CAT.length);
  assert.ok(e.cards.find(c => c.id === 's1').ex);
  assert.strictEqual(e.progress['s1:pt-es'].due, '2026-11-30');
});
prueba('tarjeta separada: las nuevas heredan el progreso de la vieja, sin tocar días ni log', () => {
  const sep = { x1: ['x1a', 'x1b'] };
  const cat = [{ id: 'x1a', pt: 'trago', es: 'traigo', deck: 'Verbos', created: 0 }, { id: 'x1b', pt: 'sei', es: 'sé', deck: 'Verbos', created: 1 }];
  const pv = { state: 'review', due: '2026-12-20', interval: 6, ease: 2.3, reps: 3, lapses: 2, ts: 7 };
  const datos = { cards: [{ id: 'x1', pt: 'trago / sei', es: 'traigo / sé', deck: 'Verbos', created: 0, mod: 1 }],
    progress: { 'x1:pt-es': pv, 'x1b:pt-es': { state: 'learning', due: '2026-12-16', interval: 0, ts: 9 } },
    days: ['2026-12-14', '2026-12-15'], log: { '2026-12-15': { nuevas: 15, repasos: 23 } } };
  const e = S.aplicarCatalogo(JSON.parse(JSON.stringify(datos)), cat, 100, [], sep);
  assert.deepStrictEqual(e.cards.map(c => c.id), ['x1a', 'x1b']);
  assert.deepStrictEqual(e.progress['x1a:pt-es'], pv);           // hereda intervalo, fecha y olvidos
  assert.strictEqual(e.progress['x1b:pt-es'].due, '2026-12-16');  // la que ya tenía progreso propio, lo conserva
  assert.ok(!e.progress['x1:pt-es'] && !e.progress['x1a:es-pt']);
  assert.ok(e.borradas.x1);
  assert.deepStrictEqual(e.days, datos.days); assert.deepStrictEqual(e.log, datos.log);
  // aplicarlo otra vez (u otro aparato) no cambia nada
  const otra = S.aplicarCatalogo(JSON.parse(JSON.stringify(e)), cat, 100, [], sep);
  assert.deepStrictEqual(otra.progress, e.progress);
  // y al sincronizar con un aparato que todavía tiene la vieja, la vieja no vuelve
  const c = S.combinarDatos(e, datos);
  assert.ok(!c.cards.some(x => x.id === 'x1'));
  // y al ponerlo al día otra vez, el progreso viejo que volvió con la sincronización se va, sin tocar el de las nuevas
  const d = S.aplicarCatalogo(c, cat, 100, [], sep);
  assert.ok(!d.progress['x1:pt-es']);
  assert.deepStrictEqual(d.progress['x1a:pt-es'], pv);
});
prueba('versión nueva del catálogo: cambia el ejemplo de las que no editaste y respeta las editadas', () => {
  const cat = [{ id: 'y1', pt: 'sou / é', es: 'ser', note: '', ex: 'Eu sou. // Você é.', exEs: 'Soy. // Sos.', deck: 'Verbos', created: 0 },
               { id: 'y2', pt: 'vou', es: 'voy', note: '', ex: 'Vou já.', exEs: 'Ya voy.', deck: 'Verbos', created: 1 }];
  const datos = { cards: [{ id: 'y1', pt: 'sou / é', es: 'ser', ex: 'Eu sou.', exEs: 'Soy.', deck: 'Verbos', created: 0, mod: 50 },
                          { id: 'y2', pt: 'vou', es: 'voy (mío)', ex: 'Mi ejemplo', exEs: 'mío', deck: 'Verbos', created: 1, mod: 80 }], progress: {} };
  const e = S.aplicarCatalogo(JSON.parse(JSON.stringify(datos)), cat, 100, [], {}, [50]);
  assert.strictEqual(e.cards[0].ex, 'Eu sou. // Você é.');
  assert.strictEqual(e.cards[0].mod, 100);
  assert.strictEqual(e.cards[1].es, 'voy (mío)');
  assert.strictEqual(e.cards[1].ex, 'Mi ejemplo');
});
prueba('catálogo: las separadas ya no están y sus partes sí', () => {
  const ids = new Set(CAT.map(c => c.id));
  for (const [vieja, nuevas] of Object.entries(SEP)) {
    assert.ok(!ids.has(vieja), vieja + ' sigue en el catálogo');
    nuevas.forEach(n => assert.ok(ids.has(n), n + ' falta en el catálogo'));
  }
});
prueba('ejemplos múltiples: misma cantidad de oraciones que de traducciones', () => {
  const mal = CAT.filter(c => c.ex.split('//').length !== c.exEs.split('//').length).map(c => c.id);
  assert.deepStrictEqual(mal, []);
});
prueba('tus tarjetas repetidas se unen y su progreso pasa a la del catálogo', () => {
  const datos = { cards: [{ id: 'cx1', pt: 'avô', es: 'abuelo', deck: 'Pronunciación', created: 9e12, mod: 9e11 }, { id: 'cx2', pt: 'avó', es: 'abuela', deck: 'Pronunciación', created: 9e12, mod: 9e11 }],
    progress: { 'cx1:pt-es': { state: 'review', due: '2026-12-01', ts: 7 }, 'cx2:pt-es': { state: 'review', due: '2026-12-05', ts: 8 } } };
  const e = aplicar(datos);
  const avo3 = CAT.find(c => c.pt === 'avô').id, avo1 = CAT.find(c => c.pt === 'avó').id;
  assert.strictEqual(e.progress[avo3 + ':pt-es'].due, '2026-12-01');
  assert.strictEqual(e.progress[avo1 + ':pt-es'].due, '2026-12-05');
  assert.ok(!e.cards.some(c => c.id === 'cx1' || c.id === 'cx2'));
});
prueba('las que salen del catálogo se borran y no vuelven', () => {
  const e = aplicar({ cards: [{ id: 's25', pt: 'roxo', es: 'violeta', deck: 'Falsos amigos', mod: 0 }], progress: {} });
  assert.ok(!e.cards.some(c => c.id === 's25')); assert.ok(e.borradas.s25);
});
prueba('una tarjeta que borraste vos no vuelve', () => {
  const e = aplicar({ cards: [], progress: {}, borradas: { s1: 123 } });
  assert.ok(!e.cards.some(c => c.id === 's1'));
});
prueba('si editaste una tarjeta después, tu texto gana', () => {
  const e = aplicar({ cards: [{ id: 's1', pt: 'esquisito', es: 'MI TEXTO', deck: 'Otro', mod: VER + 1000 }], progress: {} });
  assert.strictEqual(e.cards.find(c => c.id === 's1').es, 'MI TEXTO');
});
prueba('aplicarlo dos veces, o sincronizar dos aparatos, da lo mismo', () => {
  const a = aplicar({ cards: [{ id: 'cz', pt: 'saudade', es: 'nostalgia', deck: 'Mis tarjetas', created: 9e12, mod: 9e12 }], progress: {} });
  assert.strictEqual(JSON.stringify(aplicar(a)), JSON.stringify(a));
  const b = aplicar({ cards: [], progress: {} });
  const ab = aplicar(S.combinarDatos(a, b)), ba = aplicar(S.combinarDatos(b, a));
  assert.strictEqual(JSON.stringify(ab), JSON.stringify(ba));
  assert.ok(ab.cards.some(c => c.pt === 'saudade'));
});

console.log('Exportar resultados de la sesión');
prueba('arma el resumen con lo que respondiste en cada tarjeta', () => {
  const h = [
    { pt: 'mala', deck: 'Falsos amigos', dir: 'pt-es', nota: 2, nueva: false },
    { pt: 'Tem troco?', deck: 'Comer y pagar', dir: 'pt-es', nota: 0, nueva: true },
    { pt: 'polvo', deck: 'Falsos amigos', dir: 'es-pt', nota: 1, nueva: false },
    { pt: 'pousada', deck: 'Alojamiento', dir: 'pt-es', nota: 2, nueva: true },
    { pt: 'Tem troco?', deck: 'Comer y pagar', dir: 'pt-es', nota: 2, nueva: false },
  ];
  const t = S.resumenSesion(h, { fecha: new Date(2026, 10, 30, 22, 31), modo: 'tarjeta', racha: 2 });
  assert.ok(t.includes('lunes 30/11, 22:31'));
  assert.ok(t.includes('Total: 4 tarjetas · primer intento: ✅ 2 la sabía · 🤔 1 más o menos · ❌ 1 no la sabía · Racha: 2 días'));
  assert.ok(t.includes('NUEVAS (2)') && t.includes('REPASOS (2)'));
  assert.ok(t.includes('❌ No la sabía, y después me salió (1):\n- Comer y pagar: Tem troco?'));
  assert.ok(t.includes('🤔 Más o menos (1):\n- Falsos amigos: polvo (español → portugués)'));
  assert.ok(t.trim().endsWith('=== FIN ==='));
});
prueba('si la fallaste y cerraste antes de sacarla, queda pendiente', () => {
  const t = S.resumenSesion([{ pt: 'esperto', deck: 'Falsos amigos', dir: 'pt-es', nota: 0, nueva: false }], { fecha: new Date(), practica: true });
  assert.ok(t.includes('⏳ No la sabía y quedó pendiente (1)') && t.includes('práctica libre'));
});

console.log('Racha y aprendidas');
prueba('racha de 3 días', () => assert.strictEqual(S.racha(['2026-11-22', '2026-11-23', H], H), 3));
prueba('la racha sigue viva si estudiaste ayer', () => assert.strictEqual(S.racha(['2026-11-22', '2026-11-23'], H), 2));
prueba('la racha se corta si salteaste un día', () => assert.strictEqual(S.racha(['2026-11-21', '2026-11-22'], H), 0));
prueba('aprendida = ambas direcciones con 3+ días', () => {
  const prog = { 's1:pt-es': S.calificar(S.progresoNuevo(), 2, H) };
  assert.strictEqual(S.estaAprendida(cards[0], prog, ['pt-es', 'es-pt']), false);
  prog['s1:es-pt'] = S.calificar(S.progresoNuevo(), 2, H);
  assert.strictEqual(S.estaAprendida(cards[0], prog, ['pt-es', 'es-pt']), true);
});

console.log('Quiz');
prueba('4 opciones distintas, una correcta', () => {
  for (let i = 0; i < 50; i++) {
    const ops = S.opcionesQuiz(cards[0], 'pt-es', cards);
    assert.strictEqual(ops.length, 4);
    assert.strictEqual(new Set(ops).size, 4);
    assert.ok(ops.includes('es0'));
  }
});
prueba('dirección es-pt ofrece palabras en portugués', () => {
  const ops = S.opcionesQuiz(cards[3], 'es-pt', cards);
  assert.ok(ops.includes('pt3') && ops.every(o => o.startsWith('pt')));
});
prueba('con pocas tarjetas no se rompe', () => {
  assert.strictEqual(S.opcionesQuiz(cards[0], 'pt-es', cards.slice(0, 2)).length, 2);
});

console.log('Importar texto');
prueba('lee "portugués | español | nota" y nota vacía', () => {
  const r = S.parsearTexto('esquisito | raro | exquisito = delicioso\nsobremesa | postre | \n\n# comentario\nmal formada');
  assert.strictEqual(r.tarjetas.length, 2);
  assert.deepStrictEqual(r.tarjetas[1], { pt: 'sobremesa', es: 'postre', note: '', ex: '', exEs: '' });
  assert.deepStrictEqual(r.errores, [5]);
});
prueba('lee ejemplo y traducción (columnas 4 y 5)', () => {
  const r = S.parsearTexto('mala | valija | mala = ruim | Minha mala não chegou. | Mi valija no llegó.\nlogo | enseguida | | Volto logo. | Vuelvo enseguida.');
  assert.deepStrictEqual(r.tarjetas[0], { pt: 'mala', es: 'valija', note: 'mala = ruim', ex: 'Minha mala não chegou.', exEs: 'Mi valija no llegó.' });
  assert.strictEqual(r.tarjetas[1].note, ''); assert.strictEqual(r.tarjetas[1].ex, 'Volto logo.');
});
prueba('respeta las barras "/" dentro del texto', () => {
  const r = S.parsearTexto('puxar / empurrar | tirar / empujar (puertas) |');
  assert.strictEqual(r.tarjetas[0].pt, 'puxar / empurrar');
});

console.log(`\n${ok} pruebas pasaron${process.exitCode ? ', hay fallas' : ''}.`);
