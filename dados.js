// Dados guardados primeiro no aparelho e depois copiados para o Firebase.
// Cada registro: { data, at, sujo, apagado }. Vence sempre a versão mais recente (at).

const PRE = 'forca|';
const ls = window.localStorage;
let espaco = ls.getItem(PRE + 'usuario') || 'local';
let memoria = new Map();
let nuvem = null; // { fb, auth, db }
let usuario = null;
let rodando = null, repetir = false, espera = null;
const estado = { config: false, fase: 'local', erro: '', ultima: 0 };
let avisar = () => {};

const chave = (id, e = espaco) => `${PRE}${e}|${id}`;
function carregar() {
  memoria = new Map();
  const p = chave('');
  for (let i = 0; i < ls.length; i++) {
    const k = ls.key(i);
    if (!k.startsWith(p)) continue;
    try { memoria.set(k.slice(p.length), JSON.parse(ls.getItem(k))); } catch { /* registro ilegível: ignorado, não apagado */ }
  }
  estado.ultima = Number(ls.getItem(`${PRE}sync-hora|${espaco}`)) || 0;
}
function gravarLocal(id, r) {
  ls.setItem(chave(id), JSON.stringify(r));
  memoria.set(id, r);
}
carregar();

export const infoNuvem = () => ({ ...estado, email: usuario?.email || '', logado: espaco !== 'local', pendentes: [...memoria.values()].filter((r) => r.sujo).length });
export const aoMudar = (f) => { avisar = f; };

export const ler = (id) => { const r = memoria.get(id); return r && !r.apagado ? r.data : null; };
export const listar = (prefixo) => [...memoria].filter(([k, r]) => k.startsWith(prefixo) && !r.apagado).map(([, r]) => r.data);
export function gravar(id, data) {
  const antes = memoria.get(id);
  gravarLocal(id, { data, at: Math.max(Date.now(), (antes?.at || 0) + 1), sujo: true });
  agendar();
}
export function apagar(id) {
  const antes = memoria.get(id);
  if (!antes) return;
  gravarLocal(id, { data: null, apagado: true, at: Math.max(Date.now(), antes.at + 1), sujo: true });
  agendar();
}

function agendar(ms = 1500) {
  if (!nuvem || !usuario) return;
  clearTimeout(espera);
  espera = setTimeout(sincronizar, ms);
}
function fase(f, erro = '') { estado.fase = f; estado.erro = erro; avisar('nuvem'); }

export function sincronizar() {
  if (!nuvem || !usuario) return Promise.resolve(false);
  if (rodando) { repetir = true; return rodando; }
  rodando = (async () => {
    const dono = usuario.uid;
    const { fb, db } = nuvem;
    if (!navigator.onLine) { fase('offline'); return false; }
    fase('sincronizando');
    try {
      const col = fb.collection(db, 'usuarios', dono, 'itens');
      const marca = `${PRE}sync-marca|${dono}`;
      const desde = Number(ls.getItem(marca)) || 0;
      const r = await fb.getDocs(fb.query(col, fb.where('sync', '>', fb.Timestamp.fromMillis(Math.max(0, desde - 10000)))));
      if (usuario?.uid !== dono) return false;
      let maior = desde, mudou = false;
      r.forEach((d) => {
        const x = d.data(), meu = memoria.get(d.id);
        maior = Math.max(maior, x.sync.toMillis());
        if (meu && meu.at >= x.at) return;
        let data = null;
        if (!x.apagado) { try { data = JSON.parse(x.data); } catch { return; } }
        gravarLocal(d.id, { data, at: x.at, sujo: false, ...(x.apagado ? { apagado: true } : {}) });
        mudou = true;
      });
      ls.setItem(marca, String(maior));
      if (mudou) avisar('dados');
      for (const [id, reg] of [...memoria]) {
        if (!reg.sujo) continue;
        await fb.setDoc(fb.doc(col, id), { data: reg.apagado ? '' : JSON.stringify(reg.data), at: reg.at, apagado: !!reg.apagado, sync: fb.serverTimestamp() });
        if (usuario?.uid !== dono) return false;
        const agora = memoria.get(id);
        if (agora?.at === reg.at) gravarLocal(id, { ...agora, sujo: false });
      }
      estado.ultima = Date.now();
      ls.setItem(`${PRE}sync-hora|${espaco}`, String(estado.ultima));
      fase('ok');
      return true;
    } catch (e) {
      const c = e?.code || '';
      if (!navigator.onLine || c.includes('unavailable') || /fetch|network/i.test(e?.message || '')) fase('offline');
      else fase('erro', c.includes('permission-denied') ? 'O banco de dados recusou o acesso. As regras do Firestore não foram publicadas ou estão diferentes do manual.' : c.includes('not-found') ? 'O banco de dados Firestore ainda não foi criado no projeto.' : `Falha ao sincronizar (${c || e.message}).`);
      return false;
    }
  })().finally(() => { rodando = null; if (repetir) { repetir = false; agendar(300); } });
  return rodando;
}

// Passa para a conta o que foi registrado antes do primeiro login neste aparelho.
function adotarLocais() {
  const p = chave('', 'local'), ks = [];
  for (let i = 0; i < ls.length; i++) if (ls.key(i).startsWith(p)) ks.push(ls.key(i));
  for (const k of ks) {
    const id = k.slice(p.length);
    try {
      const r = JSON.parse(ls.getItem(k));
      // As preferências da conta têm prioridade sobre as deste aparelho.
      if (!memoria.has(id) && !r.apagado) gravarLocal(id, { ...r, at: id === 'config' ? 1 : r.at, sujo: true });
      ls.removeItem(k);
    } catch { /* mantém o registro local */ }
  }
}

export async function ligarNuvem() {
  let cfg = null;
  try { cfg = (await import('./config.js')).firebaseConfig; } catch { /* sem config.js: modo local */ }
  if (!cfg || !cfg.apiKey || !cfg.projectId) { avisar('nuvem'); return; }
  estado.config = true;
  try {
    const fb = await import('./firebase-sdk.js');
    const app = fb.initializeApp(cfg);
    const auth = fb.initializeAuth(app, { persistence: [fb.indexedDBLocalPersistence, fb.browserLocalPersistence] });
    const db = fb.getFirestore(app);
    if (cfg.emulador) {
      fb.connectAuthEmulator(auth, `http://${cfg.emulador}:9099`, { disableWarnings: true });
      fb.connectFirestoreEmulator(db, cfg.emulador, 8080);
    }
    nuvem = { fb, auth, db };
    await new Promise((pronto) => {
      fb.onAuthStateChanged(auth, (u) => {
        usuario = u;
        if (u && espaco !== u.uid) {
          espaco = u.uid;
          ls.setItem(PRE + 'usuario', u.uid);
          carregar(); adotarLocais(); avisar('dados');
        }
        if (u) agendar(0);
        else if (espaco !== 'local') fase('erro', 'A sessão expirou. Entre de novo para sincronizar.');
        else fase('local');
        pronto();
      });
    });
    window.addEventListener('online', () => agendar(0));
    window.addEventListener('offline', () => usuario && fase('offline'));
    document.addEventListener('visibilitychange', () => usuario && agendar(0));
  } catch (e) { fase('erro', `Não foi possível iniciar o Firebase (${e?.code || e?.message}).`); }
}

const ERROS = {
  'auth/invalid-email': 'E-mail inválido.',
  'auth/missing-password': 'Digite a senha.',
  'auth/weak-password': 'A senha precisa ter pelo menos 6 caracteres.',
  'auth/email-already-in-use': 'Já existe conta com esse e-mail. Use "Entrar".',
  'auth/invalid-credential': 'E-mail ou senha incorretos.',
  'auth/invalid-login-credentials': 'E-mail ou senha incorretos.',
  'auth/user-not-found': 'E-mail ou senha incorretos.',
  'auth/wrong-password': 'E-mail ou senha incorretos.',
  'auth/too-many-requests': 'Muitas tentativas. Aguarde alguns minutos.',
  'auth/network-request-failed': 'Sem internet.',
  'auth/operation-not-allowed': 'O login por e-mail e senha não foi ativado no Firebase (passo 2 da parte B do manual).',
  'auth/configuration-not-found': 'O Authentication não foi ativado no Firebase (passo 2 da parte B do manual).',
  'auth/admin-restricted-operation': 'A criação de contas está desativada no Firebase.',
  'auth/api-key-not-valid.-please-pass-a-valid-api-key.': 'A configuração do Firebase está incorreta. Gere o config.js de novo.'
};
const traduz = (e) => new Error(ERROS[e?.code] || `Não foi possível concluir (${e?.code || e?.message}).`);

export async function entrar(email, senha, criar) {
  if (!nuvem) throw new Error('Sem conexão com o Firebase. Verifique a internet e abra o app de novo.');
  try { await (criar ? nuvem.fb.createUserWithEmailAndPassword : nuvem.fb.signInWithEmailAndPassword)(nuvem.auth, email.trim(), senha); }
  catch (e) { throw traduz(e); }
}
export async function redefinirSenha(email) {
  if (!nuvem) throw new Error('Sem conexão com o Firebase.');
  try { await nuvem.fb.sendPasswordResetEmail(nuvem.auth, email.trim()); } catch (e) { throw traduz(e); }
}
export async function sair() {
  const e = espaco;
  usuario = null;
  if (nuvem) await nuvem.fb.signOut(nuvem.auth).catch(() => {});
  const p = chave('', e), ks = [];
  for (let i = 0; i < ls.length; i++) if (ls.key(i).startsWith(p)) ks.push(ls.key(i));
  ks.forEach((k) => ls.removeItem(k));
  ls.removeItem(`${PRE}sync-marca|${e}`); ls.removeItem(`${PRE}sync-hora|${e}`); ls.removeItem(PRE + 'usuario');
  espaco = 'local';
  carregar(); fase('local'); avisar('dados');
}

// Backup completo
export const exportarTudo = () => JSON.stringify({ tipo: 'backup-forca', versao: 1, criado: new Date().toISOString(), itens: Object.fromEntries([...memoria].filter(([, r]) => !r.apagado).map(([k, r]) => [k, r.data])) });
export function restaurar(texto) {
  let j;
  try { j = JSON.parse(texto); } catch { throw new Error('O arquivo de backup está corrompido.'); }
  if (j?.tipo !== 'backup-forca' || typeof j.itens !== 'object') throw new Error('Este arquivo não é um backup do app.');
  const validos = Object.entries(j.itens).filter(([k, v]) => v && typeof v === 'object' && (k === 'config' || (k.startsWith('prog:') && Array.isArray(v.dados?.treinos)) || (k.startsWith('sess:') && Array.isArray(v.exercicios))));
  if (!validos.length) throw new Error('O backup não tem dados.');
  for (const [k, v] of validos) gravar(k, v);
  return validos.length;
}
