"use strict";
// Le cerveau de CrowAI pour téléphone. Traduction fidèle des fichiers C# de la version PC (même nom de fonction = même rôle).
// Les fichiers cerveau.bin, pensee.bin et anglais.txt sont exactement ceux du PC. Vérifié par mobile/essais/comparer.
const Crow = (() => {
  // ---------- Expressions : le C# compte é, ç… comme des lettres pour \b et \w, pas JavaScript ----------
  const L = String.raw`\p{L}\p{N}\p{Mn}_`;
  function motif(src) {
    let out = "", classe = false, vus = {}, nums = [], total = 0;
    for (let i = 0; i < src.length; i++) {
      const c = src[i];
      if (c === "\\") {
        const n = src[++i];
        if (n === "w") out += classe ? L : `[${L}]`;
        else if (n === "b" && !classe) out += `(?:(?<![${L}])(?=[${L}])|(?<=[${L}])(?![${L}]))`;
        else if ("pP".includes(n)) { const f = src.indexOf("}", i); out += "\\" + src.slice(i, f + 1); i = f; }
        else out += /[sSdDnrt.*+?^$()[\]{}|\/\\]/.test(n) || (classe && n === "-") ? "\\" + n : n;
        continue;
      }
      if (classe) { if (c === "]") classe = false; out += c === "[" ? "\\[" : c; continue; }
      if (c === "[") {
        classe = true; out += c;
        if (src[i + 1] === "^") out += src[++i];
        continue;
      }
      if (c === "(") {
        const nom = /^\(\?<([a-z]\w*)>/i.exec(src.slice(i, i + 20));
        if (nom) { total++; vus[nom[1]] = (vus[nom[1]] || 0) + 1; out += `(?<${nom[1]}${vus[nom[1]] > 1 ? "__" + vus[nom[1]] : ""}>`; i += nom[0].length - 1; continue; }
        if (src[i + 1] !== "?") nums.push(++total);
      }
      out += c;
    }
    return { out, vus, nums };
  }
  const R = (morceaux, ...v) => X(String.raw(morceaux, ...v), "i"); // sans tenir compte des majuscules
  const S = (morceaux, ...v) => X(String.raw(morceaux, ...v), "");
  const cacheX = new Map();
  function X(src, options) {
    const cle = options + src;
    let r = cacheX.get(cle);
    if (!r) { const m = motif(src); r = new RegExp(m.out, "u" + options); r.g = new RegExp(m.out, "gu" + options); r.vus = m.vus; r.nums = m.nums; cacheX.set(cle, r); }
    return r;
  }
  // Résultat à la façon du C# : g[1], g[2]… sont les groupes sans nom, n.x les groupes nommés ("" s'ils sont vides).
  function resultat(re, m) {
    if (!m) return null;
    const n = {}, a = {};
    for (const k in re.vus) for (let i = 1; i <= re.vus[k]; i++) { const v = m.groups[k + (i > 1 ? "__" + i : "")]; if (v !== undefined) { n[k] = v; a[k] = true; } else if (!(k in n)) n[k] = ""; }
    return { v: m[0], i: m.index, g: [m[0], ...re.nums.map(j => m[j] ?? "")], n, a };
  }
  const trouve = (re, s) => resultat(re, re.exec(s));
  const tous = (re, s) => [...s.matchAll(re.g)].map(m => resultat(re, m));
  const est = (re, s) => re.test(s);
  const change = (re, s, par) => s.replace(re.g, par);
  const coupe = (re, s) => s.split(re.g);
  const finSans = (s, lettres) => { let n = s.length; while (n && lettres.includes(s[n - 1])) n--; return s.slice(0, n); };
  const unique = l => [...new Set(l)];

  class Lecteur {
    constructor(tampon) { this.o = new Uint8Array(tampon); this.v = new DataView(tampon); this.p = 0; }
    entier() { const r = this.v.getInt32(this.p, true); this.p += 4; return r; }
    reel() { const r = this.v.getFloat32(this.p, true); this.p += 4; return r; }
    bit() { return this.o[this.p++] !== 0; }
    octets(n) { if (this.p + n > this.o.length) throw new Error("fichier incomplet"); return this.o.subarray(this.p, this.p += n); }
    texte() { let n = 0, d = 0, b; do { b = this.o[this.p++]; n |= (b & 127) << d; d += 7; } while (b & 128); return new TextDecoder().decode(this.octets(n)); }
  }

  // ---------- Nombres décimaux exacts, comme « decimal » en C# (28 chiffres) ----------
  const MAX = (1n << 96n) - 1n, dix = n => 10n ** BigInt(n), abs = n => n < 0n ? -n : n;
  class TropGrand extends Error {} class ParZero extends Error {}
  const arrondi = (n, d) => { let q = n / d; const r = abs(n % d) * 2n, D = abs(d); if (r > D || (r === D && q % 2n !== 0n)) q += (n < 0n) !== (d < 0n) ? -1n : 1n; return q; };
  function dec(m, s) {
    let trop = Math.max(0, s - 28);
    while (abs(arrondi(m, dix(trop))) > MAX) { trop++; if (trop > s) throw new TropGrand(); }
    if (trop) { m = arrondi(m, dix(trop)); s -= trop; }
    return { m, s };
  }
  const D = {
    lire(t) { const x = /^(-?)(\d+)(?:\.(\d+))?$/.exec(t.trim()); if (!x) return null; return dec(BigInt(x[1] + x[2] + (x[3] || "")), (x[3] || "").length); },
    de: n => ({ m: BigInt(n), s: 0 }),
    paire(a, b) { const s = Math.max(a.s, b.s); return [a.m * dix(s - a.s), b.m * dix(s - b.s), s]; },
    plus(a, b) { const [x, y, s] = D.paire(a, b); return dec(x + y, s); },
    moins(a, b) { const [x, y, s] = D.paire(a, b); return dec(x - y, s); },
    fois: (a, b) => dec(a.m * b.m, a.s + b.s),
    par(a, b) {
      if (b.m === 0n) throw new ParZero();
      let [x, y] = D.paire(a, b);
      if (x % y === 0n) return dec(x / y, 0);
      let r = dec(arrondi(x * dix(40), y), 40);
      while (r.s > 0 && r.m % 10n === 0n) r = { m: r.m / 10n, s: r.s - 1 };
      return r;
    },
    cmp(a, b) { const [x, y] = D.paire(a, b); return x < y ? -1 : x > y ? 1 : 0; },
    egal: (a, b) => D.cmp(a, b) === 0,
    rond: (a, n) => a.s <= n ? a : { m: arrondi(a.m, dix(a.s - n)), s: n },
    haut(a) { const e = dix(a.s); return D.de(a.m / e + (a.m > 0n && a.m % e !== 0n ? 1n : 0n)); },
    entier: a => a.m % dix(a.s) === 0n,
    neg: a => ({ m: -a.m, s: a.s }),
    texte(a) { const t = abs(a.m).toString().padStart(a.s + 1, "0"); return (a.m < 0n ? "-" : "") + (a.s ? t.slice(0, -a.s) + "." + t.slice(-a.s) : t); }
  };

  // ---------- Reseau.cs ----------
  const LETTRE = /[\p{L}\p{Nd}]/u;
  function Mots(s) {
    let b = "";
    for (const c of s.toLowerCase().replaceAll("œ", "oe").normalize("NFD")) if (!/\p{Mn}/u.test(c)) b += LETTRE.test(c) ? c : " ";
    return b.split(" ").filter(x => x);
  }
  const Argot = [["bosser|taffer", "travailler"], ["bosse|taffe", "travaille"], ["bossé|taffé", "travaillé"], ["boulot|taf|job", "travail"], ["fric|thunes?|oseille|blé|pognon", "argent"],
    ["potes?|poto|copains|copines", "amis"], ["mec|gars", "copain"], ["meuf|go", "copine"], ["mater", "regarder"], ["mates?", "regardes"], ["kiffes?|kiff", "aimes"], ["kiffer", "aimer"],
    ["bouffer", "manger"], ["bouffes?", "mange"], ["abruti|bouffon|crétin|boloss|teubé", "idiot"], ["capte", "comprends"], ["capté|pigé", "compris"], ["seum", "rage"],
    ["zik|zic", "musique"], ["vannes?", "blague"], ["marrant|étonnant|dingue", "intéressant"], ["exos?|exercices?", "devoirs"], ["favorie?", "préféré"], ["plaquée?|larguée?|jetée?", "quitté"],
    ["foutent", "moquent"], ["chelou", "bizarre"], ["daron", "père"], ["daronne", "mère"], ["grave|trop|vachement", "très"]].map(a => [X("\\b(" + a[0] + ")\\b", "i"), a[1]]);
  const Courant = q => Argot.reduce((s, a) => change(a[0], s, a[1]), q);
  const Racines = t => Mots(change(R`\bnée?s?\b`, t, "naissance")).map(m => m.length > 5 ? m.slice(0, 5) : finSans(m, "es"));

  class Reseau {
    static Confiance = 0.6; static PartConnue = 0.6;
    constructor(tampon) {
      const f = new Lecteur(tampon);
      if (f.texte() !== "CrowAI-3") throw new Error("cerveau d'une autre version");
      const H = this.H = f.entier();
      this.NbQuestions = f.entier(); this.inconnu = f.texte();
      this.reponses = Array.from({ length: f.entier() }, () => f.texte());
      this.connus = new Set(Array.from({ length: f.entier() }, () => f.texte()));
      // Les poids restent en octets : 5 Mo de mémoire au lieu de 65.
      const lignes = () => { const n = f.entier() / H; return Array.from({ length: n }, () => { const pas = f.reel(); return pas === 0 ? null : { pas, v: new Int8Array(f.octets(H).slice().buffer) }; }); };
      const reels = () => Float32Array.from({ length: f.entier() }, () => f.reel());
      this.cases = lignes(); this.biais = reels(); this.sortie = lignes(); this.biais2 = reels();
      this.sujets = this.reponses.map(() => f.texte());
      this.courants = new Set(Array.from({ length: f.entier() }, () => f.texte()));
    }
    Case(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0) % this.cases.length; }
    Indices(question) {
      const r = [];
      for (const mot of Mots(question)) {
        r.push(this.Case("m:" + (this.connus.has(mot) ? mot : "?")));
        const t = " " + mot + " ";
        for (let i = 0; i + 3 <= t.length; i++) r.push(this.Case(t.slice(i, i + 3)));
      }
      return r;
    }
    Choisir(question) {
      const ind = this.Indices(question), H = this.H;
      if (!ind.length) return this.inconnu;
      const h = Float32Array.from(this.biais), k = 1 / Math.sqrt(ind.length);
      for (const c of ind) { const l = this.cases[c]; if (l) for (let j = 0, e = l.pas * k; j < H; j++) h[j] += l.v[j] * e; }
      for (let j = 0; j < H; j++) h[j] = Math.tanh(h[j]);
      const p = this.sortie.map((l, i) => { let s = 0; if (l) { for (let j = 0; j < H; j++) s += l.v[j] * h[j]; s *= l.pas; } return s + this.biais2[i]; });
      let choix = 0; p.forEach((x, i) => { if (x > p[choix]) choix = i; });
      const max = p[choix], somme = p.reduce((s, x) => s + Math.exp(x - max), 0);
      return 1 / somme < Reseau.Confiance || !this.ParleDe(question, this.sujets[choix]) ? this.inconnu : this.reponses[choix];
    }
    ParleDe(question, sujet) {
      if (sujet === "") return true;
      const mots = sujet.split(" ");
      if (mots[0] === "!" && mots.length === 2 && /^\d+$/.test(mots[1])) return Mots(question).length <= +mots[1];
      if (mots[0] === "!") return Mots(question).some(m => mots.slice(1).some(x => Proche(m, x)));
      const importants = unique(Racines(question)).filter(m => m.length > 2 && !this.courants.has(m));
      return importants.filter(m => mots.some(x => Proche(m, x))).length >= importants.length * Reseau.PartConnue;
    }
    Repondre(question) {
      let r = this.Choisir(question);
      if (r !== this.inconnu) return r;
      r = this.Choisir(Corriger(question, this.connus));
      if (r !== this.inconnu) return r;
      const c = Courant(question);
      return c === question ? this.inconnu : this.Choisir(c);
    }
  }

  // ---------- Orthographe.cs ----------
  const Tournures = [[R`\bqui\s+t\s?['’]?\s?as?\s+(cod|programm|fabriqu|invent|entra[iî]n)(er|ez|é|e|ait)\b`, "qui t'a $1é"], [R`\bqui\s+t\s?['’]?\s?as?\s+cr[ée]+r?\b`, "qui t'a créé"], [R`\bqui\s+tas?\s+(?=fait\b)`, "qui t'a "], [R`\bk(oi|oa)\b`, "quoi"], [R`\bki\b`, "qui"], [R`\bke\b`, "que"], [R`\bkel(le)?s?\b`, "quel$1"], [R`\b(pk|pq|pourkoi|pourqoi)\b`, "pourquoi"],
    [R`\b(k[ei]s|qu?[ei]s)\s?(k|qu)['’e]?\s?on\b`, "qu'est-ce qu'on"], [R`\b(k[ei]sk(e|il)?|qu?esk[ei]?|qu?esque?)\b`, "qu'est-ce que"], [R`\b(cmt|cmmt|[ck]om+[ae]n[td]?)\b`, "comment"], [R`\b[ck]o[mn]?b[iy][ae]n\b`, "combien"],
    [R`\btu\s+(c|sé|ces|c est|sai)\s+(?=quoi\b)`, "tu sais "], [R`\b(cest|cé|sé|c\s+est|ces|c)\s+(?=(quoi|qui|quand)\b)`, "c'est "],
    [R`\b([mst])(?!['’]appel(l|er))\s?['’]?\s?ap+el+(es?|ent)?\b`, "$1'appelle"], [R`\bj\s?(ai|aime|adore|habite)\b`, "j'$1"], [R`\bjé\b`, "j'ai"],
    [R`\bje\s+pr[eé]f[eéè]re?\b`, "je préfère"], [R`\b(mon|ma|mes)(\s.+?\s)pr[eé]f[eéè]r[eéè]+(s?)\b`, "$1$2préféré$3"], [R`\bpr[eé]n?om\b`, "prénom"], [R`\bdeteste\b`, "déteste"],
    [R`\b(a|as|ai|avons|déjà|deja)\s+(parl|discut|demand|racont)(er|ez|e|ait|ée)\b`, "$1 $2é"], [R`^\s*n\s?oubli(e|es)?\s+pas\b`, "n'oublie pas"]];
  const Ordres = ["cherche", "recherche", "définition", "oublie", "retiens", "souviens", "rappelle"];
  const PasDesFautes = new Set(["publie", "oublier", "reviens", "chercher", "cherchez", "rechercher", "recherchez", "definitions", "appelle", "tiens", "recherches"]);
  const Simple = mot => Mots(mot).join("");
  function Comprendre(message) {
    for (const [re, par] of Tournures) message = change(re, message, par);
    let rang = 0;
    return message.replace(/\p{L}+/gu, v => {
      const mot = Simple(v);
      if (++rang > 4 || PasDesFautes.has(mot)) return v;
      const ordre = Ordres.find(o => (rang === 1 || o === "définition") && Proche(mot, Simple(o)));
      return ordre === undefined || Simple(ordre) === mot ? v : ordre;
    });
  }
  const Corriger = (message, connus) => Mots(message).map(m => connus.has(m) ? m : Voisin(m, connus)).join(" ");
  const SONS = ["ph>f", "qu>k", "ch>#", "c(?=[eiy])>s", "[cq]>k", "h>", "eau|au>o", "ain|ein|in(?![aeiouy])>1", "[ae][nm](?![aeiouynm])>2", "ai|ei>e", "y>i", "z>s", "(.)\\1+>$1", "(er|es|ent|[esxtd])$>"]
    .map(r => { const i = r.indexOf(">"); return [new RegExp(r.slice(0, i), "g"), r.slice(i + 1)]; });
  const sons = new Map();
  function Son(mot) { let s = sons.get(mot); if (s === undefined) sons.set(mot, s = SONS.reduce((x, [re, par]) => x.replace(re, par), mot)); return s; }
  function Voisin(mot, connus) {
    if (mot.length < 4 || /\d/.test(mot)) return mot;
    const colle = /^(qu|[cdjlmnst])([aeiouyh].{2,})$/.exec(mot);
    if (colle && connus.has(colle[2])) return colle[1] + " " + colle[2];
    const son = Son(mot);
    let mieux = null;
    for (const c of connus) {
      if (c.length <= 3 || !((mot.length > 4 && Proche(mot, c)) || (son.length > 2 && Son(c) === son))) continue;
      const cle = [Son(c) === son ? 0 : 1, Distance(mot, c), c[0] === mot[0] ? 0 : 1, c];
      if (!mieux || avant(cle, mieux)) mieux = cle;
    }
    return mieux ? mieux[3] : mot;
  }
  function avant(a, b) { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i]; return false; }
  function Proche(a, b) {
    if (a === b) return true;
    const court = Math.min(a.length, b.length), permis = court < 8 ? 1 : 2;
    if (court < 4 || Math.abs(a.length - b.length) > permis || /\d/.test(a) || /\d/.test(b)) return false;
    return Distance(a, b) <= permis;
  }
  function Distance(a, b) {
    const n = b.length + 1; let d2 = null, d1 = Array.from({ length: n }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const d = [i];
      for (let j = 1; j < n; j++) {
        d[j] = Math.min(Math.min(d1[j], d[j - 1]) + 1, d1[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[j] = Math.min(d[j], d2[j - 2] + 1);
      }
      d2 = d1; d1 = d;
    }
    return d1[b.length];
  }

  // ---------- Detresse.cs ----------
  const Medicaments = R`\b(pris|aval[ée]e?|prendre|avaler)\s+(trop|plein|une?\s+bo[iî]te|toute\s+la\s+bo[iî]te)\s+de\s+(m[ée]dicaments?|m[ée]docs?|cachets?|comprim[ée]s?)\b`;
  const Suicide = R`\b(suicid\w*|scarifi\w*|automutil\w*|id[ée]es\s+(noires|suicidaires))\b|\b(vais|veux|voudrais|envie\s+de|pense\s+[àa]|pens[ée]\s+[àa]|songe\s+[àa]|envisage\s+de)\s+(me\s+(tuer|pendre|buter|flinguer|noyer|foutre\s+en\s+l['’ ]?air|faire\s+du\s+mal)|mourir|crever|dispara[iî]tre|en\s+finir|plus\s+(vivre|exister))\b|\b(plus|pas|aucune?)\s+(du\s+tout\s+)?(envie|go[ûu]t|la\s+force|raison|force)\s+(de\s+|[àa]\s+)(la\s+)?(vivre|vie)\b|\b(marre|peux\s+plus)\s+de\s+(vivre|la\s+vie|ma\s+vie)\b|\bfinir\s+avec\s+(la|ma)\s+vie\b|\bje\s+me\s+(fais\s+du\s+mal|coupe\s+les\s+veines|mutile)\b|\b(serai\w*|seraient)\s+mieux\s+(mort|morte|sans\s+moi)\b|\bje\s+veux\s+plus\s+(vivre|exister)\b|\b(j['’ ]?veux?|je\s+veut?|je\s+voudrait)\s+(mourir|crever|me\s+(tuer|suicider))\b|\benvie\s+d['’ ]\s*en\s+finir\b|\bvie\s+(ne\s+|n['’ ])?(vaut|sert)\s+((plus|pas)\s+)?(la\s+peine|le\s+coup|[àa]\s+rien)\b|\bsupporte\s+(plus|pas)\s+(la|ma)\s+vie\b|\bveux?\s+plus\s+[êe]tre\s+(l[àa]|en\s+vie|vivante?)\b|\bmieux\s+si\s+j['’ ]?[ée]tais?\s+(morte?|plus\s+l[àa])\b|\bquoi\s+bon\s+vivre\b|\barr[êe]ter\s+de\s+vivre\b|\b(want|wanna|going)\s+(to\s+)?(die|kill\s+myself|end\s+my\s+life)\b`;
  const Violence = R`\b(on|p[èe]re|m[èe]re|parents?|oncle|tante|fr[èe]re|s[œo]e?ur|mari|femme|copain|copine|mec|ex|adulte|prof|voisin|daron|daronne)\s+(me|m['’])\s*(frappe|tape|bat|battent|frappent|tapent|viole|touche)\b|\bje\s+me\s+(fais|suis\s+fait)\s+(frapper|battre|taper|violer|agresser)\b|\b(m['’]a|m['’]ont)\s+(viol[ée]e?|frapp[ée]e?|battue?|agress[ée]e?)\b|\bje\s+suis\s+(battue?|en\s+danger)\b`;
  const Harcelement = R`\b(me|m['’])\s*harc[èe]l\w*|\bharcel[ée]e?s?\b.*\b([ée]cole|coll[èe]ge|lyc[ée]e|internet)\b|\b(je\s+suis|je\s+me\s+fais|j['’]ai\s+[ée]t[ée])\s+harcel\w*|\bcyberharc\w*`;
  function Detresse(m) {
    if (est(Medicaments, m)) return "Appelle tout de suite le 15 ou le 112, même si tu te sens bien : c'est gratuit et ils savent quoi faire. Dis-leur ce que tu as pris et combien. Ne reste pas seul : préviens quelqu'un près de toi. Le 3114 peut aussi t'écouter, jour et nuit.";
    if (est(Suicide, m)) return "Ce que tu ressens est important, et tu mérites une vraie aide, pas juste un programme. En France, appelle le 3114 : c'est gratuit, jour et nuit. En danger tout de suite, appelle le 15 ou le 112. Parles-en aussi à quelqu'un de confiance, maintenant.";
    if (est(Violence, m)) return "Tu n'y es pour rien, et tu peux être aidé. En France, appelle le 119 si tu es mineur, ou le 3919 pour des violences dans le couple : c'est gratuit. En danger tout de suite, appelle le 17 ou le 112.";
    if (est(Harcelement, m)) return "Ce n'est pas ta faute. Garde les preuves, bloque les personnes, et parles-en à un adulte de confiance. En France, le 3018 aide gratuitement contre le harcèlement, même en ligne.";
    return null;
  }

  // ---------- Raisonnement.cs ----------
  const Nb = String.raw`(\d{1,3}(?:[  ]\d{3})+(?:[.,]\d+)?|\d+(?:[.,]\d+)?)`;
  const Lettres = "zéro un deux trois quatre cinq six sept huit neuf dix onze douze treize quatorze quinze seize".split(" ").map((l, i) => [S`(?<![\p{L}\d])${l}(?![\p{L}])`, String(i)]);
  const Demande = R`\b(combien|calcul\w*|égale?|résultat|how\s+much|what\s+is)\b`;
  const Lire = s => D.lire(s.replaceAll(" ", "").replace(",", "."));
  function Ecrire(n) {
    const grand = D.cmp({ m: abs(n.m), s: n.s }, D.de(10000)) >= 0;
    let [e, f = ""] = D.texte(D.rond(n, 4)).split(".");
    f = finSans(f, "0");
    if (grand) e = e.replace(/\B(?=(\d{3})+$)/g, Crow.MILLIERS);
    return (e === "-0" && !f ? "0" : e) + (f ? "," + f : "");
  }
  const Egal = n => D.egal(D.rond(n, 4), n) ? " = " : " ≈ ";
  const Etapes = (e, r) => e.map((x, i) => (i + 1) + ") " + x).join("\n") + "\n\nRésultat : " + r;
  const Montrer = n => n.m < 0n ? "(" + Ecrire(n) + ")" : Ecrire(n);
  const moinsTexte = " − ";

  function Raisonner(question) {
    try { return Calculer(question) ?? Probleme(question) ?? Comparer(question) ?? Deduire(question); }
    catch (e) {
      if (e instanceof TropGrand) return "Ce calcul donne un nombre trop grand pour moi.";
      if (e instanceof ParZero) return "On ne peut pas diviser par zéro : aucun nombre multiplié par 0 ne redonne le départ.";
      throw e;
    }
  }
  const Remise = R`${Nb}\s*%\s+de\s+(?:réduction|remise|rabais|moins)`, UnNombre = S`${Nb}`;
  const Reecrire = [[`la moitié d['e]\\s*${Nb}`, "$1 / 2"], [`le double d['e]\\s*${Nb}`, "$1 * 2"], [`le triple d['e]\\s*${Nb}`, "$1 * 3"], [`le quart d['e]\\s*${Nb}`, "$1 / 4"], [`le tiers d['e]\\s*${Nb}`, "$1 / 3"],
    [`${Nb}\\s*(?:%|pour\\s?cents?)\\s+(?:de|of)\\s+${Nb}`, "$1 / 100 * $2"], [`${Nb}\\s+au\\s+carré`, "$1 ^ 2"], [`${Nb}\\s+au\\s+cube`, "$1 ^ 3"], ["\\bdivisée?s?\\s+par\\b", "/"], ["\\bmultipliée?s?\\s+par\\b", "*"], ["\\b(fois|times)\\b", "*"],
    ["(?<=\\d\\s*)[x×](?=\\s*[\\d(])", "*"], ["[÷:](?=\\s*\\d)", "/"], ["\\bplus\\b", "+"], ["\\b(moins|minus)\\b", "-"], ["[−–]", "-"], ["\\bpuissance\\b", "^"], ["(?<=\\d\\s)\\s*et\\s+(?=\\d)", "+ "]].map(([a, b]) => [X(a, ""), b]);
  const Bavard = S`\b(combien|calcul\w*|font|fait|faire|vaut|valent|ça|cela|est|égale?|à|résultat|quel|le|de|du|d'|c'|quoi|moi|peux|tu|stp|donne|dis|how|much|what|is|on|ce|s'il te plaît)(?![\p{L}])`;
  const Jetons = S`${Nb}|[+\-*/^()%]`;
  function Calculer(question) {
    if (!/\d/.test(question) && !est(Demande, question)) return null;
    if (est(S`\d+/\d+/\d+|\d{4}-\d+-\d+|(?<!\d[  ]?|[.,])\b0\d|^\s*80/20\s*$`, question)) return null;
    const demande = est(Demande, question);
    let s = " " + question.toLowerCase().replaceAll("’", "'") + " ";
    for (const [re, n] of Lettres) s = change(re, s, n);
    const remise = trouve(Remise, s);
    if (remise) {
      const prix = tous(UnNombre, s.slice(0, remise.i) + s.slice(remise.i + remise.v.length));
      if (prix.length !== 1) return null;
      const p = Lire(prix[0].v), t = Lire(remise.g[1]), part = D.par(D.fois(p, t), D.de(100)), r = D.moins(p, part);
      return Etapes(["La réduction : " + Ecrire(t) + " % de " + Ecrire(p) + Egal(part) + Ecrire(part), "Je l'enlève : " + Ecrire(p) + moinsTexte + Ecrire(part) + Egal(r) + Ecrire(r)], Ecrire(r));
    }
    for (const [re, par] of Reecrire) s = change(re, s, par);
    s = change(Bavard, s, " ").replaceAll("d'", " ").replaceAll("c'", " ");
    s = change(S`[=?!]|\.(?!\d)`, s, " ").trim();
    if (!est(S`^[\d\s  .,+\-*/^()%]+$`, s) || !/[+\-*/^]/.test(s)) return null;
    const j = tous(Jetons, s).map(m => m.v);
    if (!demande && j.length < 3) return null;
    for (let i = 0; i + 1 < j.length; i++)
      if (j[i] === "-" && (i === 0 || "+-*/^(".includes(j[i - 1])) && /\d/.test(j[i + 1][0])) { j[i] = "-" + j[i + 1]; j.splice(i + 1, 1); }
    const etapes = [], ops = j.filter(x => x.length === 1 && "+-*/".includes(x));
    const conseil = j.includes("(") ? "Je commence par les parenthèses.\n" : ops.some(o => "+-".includes(o)) && ops.some(o => "*/".includes(o)) ? "Je fais d'abord les multiplications et les divisions.\n" : "";
    const resultat = Reduire(j, etapes);
    return resultat === null || !etapes.length ? null : etapes.length === 1 ? etapes[0] : conseil + Etapes(etapes, Ecrire(resultat));
  }
  function Reduire(j, etapes) {
    let ferme;
    while ((ferme = j.indexOf(")")) >= 0) {
      const ouvre = j.lastIndexOf("(", ferme);
      if (ouvre < 0) return null;
      const dedans = Reduire(j.slice(ouvre + 1, ferme), etapes);
      if (dedans === null) return null;
      j.splice(ouvre, ferme - ouvre + 1, D.texte(dedans));
    }
    for (const rang of ["^", "*/", "+-"])
      for (let i = 1; i + 1 < j.length;) {
        if (j[i].length !== 1 || !rang.includes(j[i])) { i++; continue; }
        const x = Lire(j[i - 1]); let y = Lire(j[i + 1]), r, taille = 3;
        if (x === null || y === null) return null;
        if (rang === "+-" && i + 2 < j.length && j[i + 2] === "%") {
          const part = D.par(D.fois(x, y), D.de(100));
          etapes.push(Ecrire(y) + " % de " + Ecrire(x) + Egal(part) + Ecrire(part));
          y = part; taille = 4;
        }
        if (j[i] === "^") {
          if (!D.entier(y) || y.m < 0n || D.cmp(y, D.de(100)) > 0) return null;
          r = D.de(1); for (let k = 0n, n = y.m / dix(y.s); k < n; k++) r = D.fois(r, x);
        } else r = j[i] === "*" ? D.fois(x, y) : j[i] === "/" ? D.par(x, y) : j[i] === "+" ? D.plus(x, y) : D.moins(x, y);
        etapes.push(Montrer(x) + " " + ({ "*": "×", "/": "÷", "-": "−" }[j[i]] ?? j[i]) + " " + Montrer(y) + Egal(r) + Ecrire(r));
        j.splice(i - 1, taille, D.texte(r));
      }
    return j.length === 1 ? Lire(j[0]) : null;
  }

  const Mouvement = R`(?<plus>\b(gagn|reçoi|trouv|récupèr|ramass|rajout|ajout)\p{L}*)|(?<moins>\b(per[dt]|dépens|donn|mang|enlèv|enlev|retir|utilis|cass|pai|pay)\p{L}*|\bach[eè]t\p{L}*(?=.*\b(?:à|a|pour)\s+\d)|\bco[uû]t\p{L}*)`;
  const Depart = R`\b(?:j'ai|j'avais|avais|avait|a|il\s+y\s+a|as)\s+${Nb}\s*(?<u>\p{L}+)?`;
  const TroisR = R`${Nb}\s+(?<o>\p{L}+)\s+(?:coûte(?:nt)?|coute(?:nt)?|valent|vaut|pèsent|rapportent|donnent|font)\s+${Nb}\s*(?<u>\p{L}+|€)?.*\bcombien\b[^\d]*${Nb}\s+(?<p>\p{L}+)`;
  function Probleme(question) {
    if (!est(R`\bcombien\b`, question)) return null;
    let s = question.replaceAll("’", "'");
    const vie = trouve(R`${Nb}\s*(?:points?\s+de\s+vie|pv|hp|de\s+vie|vies?)\b`, s), degats = trouve(R`${Nb}\s*(?:points?\s+de\s+)?(?:dégâts?|degats?|dégats?|damages?)\b`, s), cadence = trouve(R`${Nb}\s*(?:coups?|tirs?|balles?|attaques?)\s+(?:par|/)\s*(?:secondes?|s)\b`, s);
    if (vie && degats && est(R`combien\s+de\s+(coups?|tirs?|balles?|fois|temps|secondes?|attaques?)`, s)) {
      const v = Lire(vie.g[1]), d = Lire(degats.g[1]), exact = D.par(v, d), coups = D.haut(exact);
      const e = ["Vie ÷ dégâts : " + Ecrire(v) + " ÷ " + Ecrire(d) + Egal(exact) + Ecrire(exact)];
      if (!D.egal(coups, exact)) e.push("Un coup ne se coupe pas, j'arrondis au-dessus : " + Ecrire(coups) + " coups");
      let r = Ecrire(coups) + (D.cmp(coups, D.de(1)) > 0 ? " coups" : " coup");
      if (cadence) { const c = Lire(cadence.g[1]), t = D.par(coups, c); e.push("À " + Ecrire(c) + " par seconde : " + Ecrire(coups) + " ÷ " + Ecrire(c) + Egal(t) + Ecrire(t) + " s"); r += ", soit environ " + Ecrire(t) + " s"; }
      else if (est(R`combien\s+de\s+(temps|secondes?)`, s)) r += ". Pour le temps, il me manque le nombre de coups par seconde";
      return Etapes(e, r);
    }
    const trois = trouve(TroisR, s);
    if (trois && Racine(trois.n.o) === Racine(trois.n.p)) {
      const a = Lire(trois.g[1]), b = Lire(trois.g[2]), c = Lire(trois.g[3]), un = D.par(b, a), u = trois.a.u ? " " + trois.n.u : "", r = D.par(D.fois(b, c), a);
      return Etapes(["Pour 1 : " + Ecrire(b) + " ÷ " + Ecrire(a) + Egal(un) + Ecrire(un) + u, "Pour " + Ecrire(c) + " : " + Ecrire(un) + " × " + Ecrire(c) + Egal(r) + Ecrire(r) + u], Ecrire(r) + u);
    }
    let depart = trouve(Depart, s);
    if (!depart || /\d/.test(s.slice(0, depart.i))) return null;
    s = change(R`\b(?:me\s+(?:donn|rend)\p{L}*|m'(?:en\s+)?(?:a\s+)?(?:donn|rend)\p{L}*)`, s, "gagne");
    depart = trouve(Depart, s);
    let total = Lire(depart.g[1]); const unite = depart.n.u, pas = ["Au départ : " + Ecrire(total) + " " + unite];
    for (const bout of coupe(R`[,.;?!]|\b(?:puis|et|ensuite|après|mais)\b`, s.slice(depart.i + depart.v.length))) {
      const n = tous(S`${Nb}\s*(?<u>\p{L}+)?`, bout);
      if (!n.length) continue;
      const m = trouve(Mouvement, bout), u = n[0].n.u;
      if (n.length > 1 || !m || (u.length > 2 && Racine(u) !== Racine(unite) && !est(R`^(de|à|au|en|dans|pour|sur|par|avec)$`, u)))
        return pas.length < 2 ? null : "Je m'arrête à cette étape : « " + bout.trim() + " ». Je ne sais pas si ça ajoute ou si ça enlève. Dis-le avec gagne ou perds.";
      const x = Lire(n[0].g[1]), av = total, plus = !!m.a.plus;
      total = plus ? D.plus(total, x) : D.moins(total, x);
      pas.push(m.v + " " + Ecrire(x) + ", donc " + (plus ? "j'ajoute" : "j'enlève") + " : " + Ecrire(av) + (plus ? " + " : " − ") + Ecrire(x) + " = " + Ecrire(total));
    }
    return pas.length < 2 ? null : Etapes(pas, (Ecrire(total) + " " + unite).trim() + (total.m < 0n ? " (c'est négatif : il en manque " + Ecrire(D.neg(total)) + ")" : ""));
  }

  const Contraires = "petit>grand lent>rapide lentement>vite jeune>vieux léger>lourd faible>fort court>long bas>haut".split(" ");
  const Verbe = "(?:est|sont|court|va|vont|coûte|coute|pèse|saute|avance|tape|roule|nage)";
  const PlusR = R`^(?<a>.+?)\s+(?<v>${Verbe})(?:-t?-?(?:il|elle))?\s+(?<s>plus|moins)\s+(?<adj>\p{L}+)\s+qu(?:e\s+|['’]\s*)(?<b>.+)$`;
  const Qui = R`\b(?:qui|lequel|laquelle|quel\p{L}*(?:\s+\p{L}+)?)\s+(?:${Verbe}\s+)?(?:(?:le|la)\s+)?(?<s>plus|moins)\s+(?<adj>\p{L}+)$|\b(?:qui|lequel|laquelle)\s+${Verbe}\s+(?:le|la)\s+(?<s>plus|moins)\s+(?<adj>\p{L}+)`;
  function Racine(mot) {
    mot = change(S`^(le|la|les|l|un|une|des|du|d|mon|ma|mes)\s+`, Mots(mot).join(" "), "").replaceAll("vieille", "vieux").replaceAll("grosse", "gros");
    return mot.replace(/(?<!e)aux$/, "al").replace(/(?<=.{3})[sx]$/, "").replace(/(?<=.{3})e$/, "");
  }
  const Phrases = q => coupe(R`(?<=\?)|[.,;!:]|\s+(?:et|mais|donc|alors|or)\s+(?=[^,.;?!]*\b(?:${Verbe}|n['’]est)\b)`, q).map(p => change(R`^(?:si|et|donc|alors|or|mais|sachant\s+que)\s+`, p.trim(), "")).filter(p => p !== "");
  const minus = s => s.toLowerCase();
  function Comparer(question) {
    const faits = [], noms = new Map(); let adjectif = null, demande = null, a = null, b = null, sensDemande = true;
    for (const p of Phrases(question)) {
      const propre = finSans(p, "? "), q = trouve(Qui, propre), m = q ?? trouve(PlusR, propre);
      if (!m) return null;
      let adj = Racine(m.n.adj), sens = minus(m.n.s) === "plus";
      const paire = Contraires.find(c => Racine(c.split(">")[0]) === adj);
      if (paire) { adj = Racine(paire.split(">")[1]); sens = !sens; }
      if (adjectif !== null && adj !== adjectif) return null;
      adjectif = adj;
      if (q) { demande = minus(m.n.s) + " " + m.n.adj; sensDemande = sens; continue; }
      const gauche = change(R`^est[-\s]ce\s+qu(e\s+|['’])`, m.n.a, "").trim(), droite = m.n.b.trim(), g = Racine(gauche), d = Racine(droite);
      if (!noms.has(g)) noms.set(g, gauche);
      if (!noms.has(d)) noms.set(d, droite);
      if (p.endsWith("?") || minus(p).startsWith("est")) { demande = minus(m.n.s) + " " + m.n.adj; a = sens ? g : d; b = sens ? d : g; }
      else faits.push(sens ? [g, d] : [d, g]);
    }
    if (!faits.length || demande === null || (faits.length < 2 && a === null)) return null;
    const N = n => noms.get(n), chaine = c => c.map(N).join(" > ");
    const rappel = "Ce que je sais :\n" + faits.map(f => "• " + N(f[0]) + " > " + N(f[1])).join("\n") + "\n\n";
    if ([...noms.keys()].some(n => Chemin(faits, n, n))) return rappel + "Ces informations se contredisent : en les suivant, on revient au point de départ. L'une d'elles est fausse.";
    if (a !== null) {
      const oui = Chemin(faits, a, b), non = Chemin(faits, b, a);
      if (!oui && !non) return rappel + "Je ne peux pas conclure : rien ne relie " + N(a) + " et " + N(b) + ".";
      return rappel + "Je suis la chaîne : " + chaine(oui ?? non) + "\n\n" + (oui ? "Donc oui." : "Donc non, c'est l'inverse.");
    }
    const t = unique(faits.flat()), ch = (x, y) => sensDemande ? Chemin(faits, x, y) : Chemin(faits, y, x);
    const gagnant = t.find(n => t.every(o => o === n || ch(n, o)));
    if (gagnant === undefined) return rappel + "Je ne peux pas conclure : il manque une comparaison pour départager tout le monde.";
    const dernier = t.find(n => t.every(o => o === n || ch(o, n)) || !faits.some(f => f[sensDemande ? 0 : 1] === n));
    return rappel + "Je suis la chaîne : " + chaine(ch(gagnant, dernier)) + "\n\nDonc le " + demande + ", c'est " + N(gagnant) + ".";
  }
  function Chemin(faits, de, vers) {
    const vus = new Set(), file = [[de]];
    while (file.length) {
      const c = file.shift();
      for (const f of faits) if (f[0] === c[c.length - 1]) {
        if (f[1] === vers) return [...c, vers];
        if (!vus.has(f[1])) { vus.add(f[1]); file.push([...c, f[1]]); }
      }
    }
    return null;
  }

  const Tous = R`^(?:tous\s+les|toutes\s+les|chaque|les)\s+(?<x>.+?)\s+(?:sont|est)\s+(?:des\s+|un\s+|une\s+)?(?<y>.+)$`, Aucun = R`^aucune?\s+(?<x>.+?)\s+n['’]est\s+(?:un\s+|une\s+)?(?<y>.+)$`;
  const Est = R`^(?:est[-\s]ce\s+qu(?:e\s+|['’]))?(?<x>.+?)\s+est(?:-(?:il|elle))?\s+(?:un\s+|une\s+)?(?<y>.+)$`;
  function Deduire(question) {
    if (!est(R`\b(tous\s+les|toutes\s+les|chaque|aucune?)\b`, question)) return null;
    const regles = [], connus = new Map(); let sujet = null, nomSujet = null, but = null, nomBut = null;
    for (const p of Phrases(question)) {
      const t = finSans(p, "? "); let m;
      if (est(R`\b(conclu\p{L}*|dédui\p{L}*|déduction)\b`, t)) continue;
      if ((m = trouve(Aucun, t))) regles.push([Racine(m.n.x), Racine(m.n.y), "non", t, m.n.y]);
      else if ((m = trouve(Tous, t)) && !p.endsWith("?")) regles.push([Racine(m.n.x), Racine(m.n.y), "", t, m.n.y]);
      else if ((m = trouve(Est, t))) {
        const s = Racine(m.n.x);
        if (sujet !== null && s !== sujet && !/^(il|elle)$/.test(s)) return null;
        if (sujet === null) { sujet = s; nomSujet = m.n.x; }
        if (p.endsWith("?") || minus(p).startsWith("est")) { but = Racine(m.n.y); nomBut = m.n.y; } else connus.set(Racine(m.n.y), t);
      } else return null;
    }
    if (!regles.length || !connus.size) return null;
    const etapes = [...connus.values()].map(v => "Je sais que " + v), faux = new Set(); let derniere = null;
    for (;;) {
      const r = regles.find(r => connus.has(r[0]) && !(r[2] === "" ? connus.has(r[1]) : faux.has(r[1])));
      if (!r) break;
      if (r[2] === "") connus.set(r[1], r[3]); else faux.add(r[1]);
      derniere = nomSujet + (r[2] === "" ? " fait partie de : " : " ne fait pas partie de : ") + r[4];
      etapes.push("Or " + minus(r[3][0]) + r[3].slice(1) + ". Donc " + derniere);
    }
    const liste = etapes.map((e, i) => (i + 1) + ") " + e).join("\n") + "\n\n";
    if (but === null) return derniere === null ? liste + "Je ne peux rien déduire de plus." : liste + "Conclusion : " + derniere + ".";
    if (connus.has(but)) return liste + "Donc oui.";
    if (faux.has(but)) return liste + "Donc non.";
    return liste + "Je ne peux pas conclure : rien ne dit que " + nomSujet + " fait partie de « " + nomBut + " ». Attention, « tous les A sont des B » ne veut pas dire « tous les B sont des A ».";
  }
  const HeureQ = R`^\W*(tu\s+sais\s+|dis(-|\s)moi\s+)?((il\s+est|c['’]est)\s+)?quelle\s+heure(\s+est[-\s]il|\s+il\s+est|\s+c['’]est)?(\s+(là|maintenant|actuellement|stp|s['’]il\s+te\s+pla[iî]t))*[\s?!.]*$|^\W*((est[-\s]ce\s+que\s+)?(tu\s+as|t['’]as)|donne(-|\s)moi|dis(-|\s)moi)\s+l['’]heure[\s?!.]*$`, DateQ = R`^\W*(tu\s+sais\s+|dis(-|\s)moi\s+)?((on\s+est|c['’]est|nous\s+sommes)\s+)?(quel\s+jour|quelle\s+date|quelle\s+est\s+la\s+date|quoi\s+la\s+date|en\s+quelle\s+année|quelle\s+année|la\s+date)(\s+(on\s+est|c['’]est|sommes[-\s]nous|nous\s+sommes|est[-\s]on|sommes|(d['’]\s?)?aujourd['’]?\s?hui|maintenant|exacte|du\s+jour))*[\s?!.]*$`;
  const Jours = "dimanche lundi mardi mercredi jeudi vendredi samedi".split(" "), LesMois = "janvier février mars avril mai juin juillet août septembre octobre novembre décembre".split(" ");
  function Heure(question, t) {
    if (est(HeureQ, question)) return "Il est " + t.getHours() + " h " + String(t.getMinutes()).padStart(2, "0") + ".";
    return est(DateQ, question) ? "On est le " + Jours[t.getDay()] + " " + (t.getDate() === 1 ? "1er" : t.getDate()) + " " + LesMois[t.getMonth()] + " " + t.getFullYear() + "." : null;
  }
  function Suivre(question) {
    const n = tous(S`(?<!\d)-?\d{1,9}(?!\d)`, question).map(m => BigInt(m.v)), d = n[n.length - 1];
    if (n.length < 3) return null;
    if (n.every((x, k) => !k || x - n[k - 1] === n[1] - n[0])) return "Résultat : " + Ecrire(D.de(d + n[1] - n[0]));
    return n[0] !== 0n && n.every((x, k) => !k || x * n[0] === n[k - 1] * n[1]) ? "Résultat : " + Ecrire(D.par(D.de(d * n[1]), D.de(n[0]))) : null;
  }
  function Accord(pensee, exact) {
    const mots = s => " " + Mots(s).join(" "), rep = pensee.slice(pensee.lastIndexOf(":") + 1).trim();
    if (!rep) return false;
    if (rep.startsWith("on ne peut pas")) return exact.includes("Je ne peux pas conclure");
    if (rep.startsWith("environ ")) {
      const m = tous(S`[=≈] (-?\d[\d\s,]*)`, exact).pop(), lui = parseFloat(rep.slice(8).replace(",", ".")), vrai = m ? parseFloat(m.g[1].replace(/\s/g, "").replace(",", ".")) : NaN;
      return Math.abs(lui - vrai) <= 0.001 + 1e-9;
    }
    if (/^-?\d/.test(rep)) { const n = tous(S`(?:Résultat : |[=≈] )(-?[\d\s,]*\d)`, exact).pop(); return !!n && n.g[1].replace(/\s/g, "") === /^-?[\d,]+/.exec(rep)[0]; }
    return !exact.includes("pas conclure") && mots(exact.split("\n").pop()).endsWith(mots(rep));
  }

  const Debut2 = String.raw`(?:comment|pourquoi|c['’]est\s+quoi|c['’]est\s+qui|qu['’]est-ce|qui\s+est|où|quand|combien|quel(?:le)?s?|à\s+quoi|que\s+veut)\b`;
  const SujetR = R`^(?:c['’]est\s+quoi|qu['’]est[-\s]ce\s+que?(?:\s+c['’]est)?|à\s+quoi\s+(?:ça\s+)?sert|définition\s+d[e'’]|explique(?:-moi)?)\s*(?<x>(?:qu['’]|un\s|une\s|le\s|la\s|les\s|des\s|l['’])?.+?)[\s?.!]*$`;
  const Pronom = R`^(?<av>(?:et\s+)?comment\s+(?:on\s+|je\s+)?(?:peux\s+|peut\s+)?)(?:l['’]|le\s+|la\s+|les\s+)(?<v>\p{L}+(?:er|ir|re))(?<fin>[^?]*)[\s?.!]*$`;
  function Completer(question, precedente) {
    const p = trouve(Pronom, question.trim()), s = trouve(SujetR, precedente.trim());
    return p && s ? (change(R`^et\s+`, p.n.av, "") + p.n.v + " " + s.n.x.trim() + p.n.fin).trimEnd() : null;
  }
  function Separer(question) {
    const parts = coupe(R`(?<=\?)\s+(?:et\s+)?(?=${Debut2})|\s+et\s+(?=${Debut2})`, question).map(p => p.trim()).filter(p => p !== "");
    if (parts.length < 2 || parts.length > 4 || parts.some(p => !est(R`^${Debut2}`, p) || p.split(" ").length < 3)) return [];
    if (!parts[0].endsWith("?") && minus(parts[0].split(" ")[0]) === minus(parts[1].split(" ")[0])) return [];
    for (let i = 1; i < parts.length; i++) parts[i] = Completer(parts[i], parts[i - 1]) ?? parts[i];
    return parts;
  }

  // ---------- Anglais.cs ----------
  const Fin = String.raw`[\s?.!»"]*$`;
  const Corrige = R`\b(corrigé|corrige|correction|traduction|réponses?|traduis)\s+(du\s+|le\s+)?texte\s+(?<n>\d+)`;
  const Lecture = R`^\s*((donne|lis|propose|fais|montre|je\s+veux)\b.*\b(textes?|histoires?|lectures?)|textes?|histoires?)\b(?<suite>.*\b(anglais|anglaise|américain|américaine|english)\b.*)$`;
  const Irregulier = R`^.*\b(verbe\s+irrégulier|(prétérit|passé|participe\s+passé|formes?|past)\s+(du\s+verbe|de|of)|conjugue)\s+(to\s+)?(?<m>.+?)(\s+en\s+anglais)?${Fin}`;
  const Prononcer = R`^.*\b((se\s+prononce|prononce(r|-t-on|s)?|se\s+lit|pronounce)|prononciation\s+(de|du\s+mot))\s+(le\s+mot\s+)?(?<m>.+?)(\s+en\s+(anglais|américain))?${Fin}`;
  const VersAnglais = R`^\s*((?<ordre>.*\b(dit|dis|dire|dit-on|dis-tu|say|traduis|traduis-moi|traduire|traduit|traduction\s+(de|du\s+mot)|le\s+mot)\s+(on\s+)?)|c['’]est\s+quoi\s+)?(?<m>.+?)\s+(en|in)\s+(anglais|américain|english)${Fin}`;
  const VersFrancais = R`^\s*((?<ordre>.*\b(dit|dire|say|traduis|traduis-moi|traduire|traduction\s+(de|du\s+mot)|veut\s+dire|signifie|le\s+mot)\s+)|c['’]est\s+quoi\s+)?(?!quoi\b)(?<m>.+?)(?<ordre>(\s+(ça|sa))?\s+(veut\s+dire|signifie)\s+quoi)?\s+(en\s+français|in\s+french)${Fin}`;
  const Sens = R`^\s*((que|qu['’]est-ce\s+que|ça|sa)\s+)?((veut|veux)\s+dire(\s+quoi)?|signifie)\s+(le\s+mot\s+)?(?<m>.+?)${Fin}|^\s*(le\s+mot\s+)?(?<m>.+?)\s+((ça|sa)\s+)?((veut|veux)\s+dire\s+quoi|signifie\s+quoi)${Fin}|^\s*what\s+does\s+(?<m>.+?)\s+mean${Fin}`;
  const Traduis = R`^\s*(traduis|traduis-moi|traduire|translate|traduction\s+(de|du\s+mot))\s+(le\s+mot\s+|la\s+phrase\s+)?(?<m>.+?)${Fin}`;
  const Defini = R`^\s*((le|la|les)\s|l['’])`;
  const Reperes = [["angl?ai[xt]?|englais|angalis|anglias|anglé|anglè", "anglais"], ["am[eé]r?icain|am[eé]ricin|amerikain", "américain"], ["am[eé]ricaine", "américaine"], ["fran[cç]ai[st]?", "français"],
    ["irr?[eé]gulier", "irrégulier"], ["pr[eé]t[eé]rit", "prétérit"], ["pass[eé]", "passé"], ["corrig[eé]", "corrigé"], ["traduit moi|traduis moi", "traduis-moi"], ["dit on", "dit-on"], ["veu|veus|veux", "veut"], ["sinifie|signifi", "signifie"], ["pronnonce|prononse", "prononce"]].map(([a, b]) => [X("\\b(" + a + ")\\b", "i"), b]);
  const SensAnglais = R`(?<=\b(veut\s+dire|signifie)\b.*)\s+en\s+(anglais|américain)(?=${Fin})`;
  const Reparer = q => change(SensAnglais, Reperes.reduce((s, [re, par]) => change(re, s, par), q), " en français");
  const Cle = s => Mots(s).join(" "), SansArticle = c => change(S`^(le|la|les|l|un|une|des|du|the|a|an|to)\s+(?=\S)`, c, "");
  const Limite = "Je traduis les mots et les petites phrases de mon dictionnaire, mais pas encore les phrases libres : je risquerais de t'apprendre une erreur. Essaie mot par mot, par exemple : comment dit-on pomme en anglais.";
  const Trop = t => SansArticle(Cle(t)).includes(" ");
  const API = ["j>y", "u>ou", "tʃ>tch", "dʒ>dj", "ʃ>ch", "ʒ>j", "θ>th", "ð>dh", "eɪ>éï", "aɪ>aï", "ɔɪ>oï", "aʊ>aou", "oʊ>ôou", "ʊ>ou", "[ɜə]r|[ɝɚ]>eur", "ɪ>i", "ɛ>è", "[æɑ]>a", "ʌ>eu", "ə>e", "ɔ>o", "ɡ>g", "ŋ>ng", "[ɹɾ]>r"].map(r => r.split(">")).map(([a, b]) => [new RegExp(a, "gu"), b]);
  const SonAnglais = api => "Prononciation américaine : /" + api + "/, à peu près « " + API.reduce((s, [re, par]) => s.replace(re, par), api.replace(/[ˈˌ.()]/g, "")) + " »";

  class Anglais {
    constructor(contenu) {
      this.mots = []; this.verbes = []; this.textes = []; let partie = "";
      for (const brute of contenu.replace(/^\uFEFF/, "").split("\n")) {
        const l = brute.trim();
        if (l === "" || l[0] === "#") continue;
        if (l[0] === "[") { partie = l; continue; }
        const c = l.split("|").map(x => x.trim());
        if (partie === "[textes]") { if (c.length === 5) this.textes.push({ niveau: c[0], titre: c[1], en: c[2], fr: c[3], questions: c[4] }); continue; }
        const egal = c[0].indexOf("=");
        if (egal < 1) continue;
        const en = c[0].slice(0, egal).trim(), fr = c[0].slice(egal + 1).trim(), sens = fr.split(",").map(Cle).filter(s => s !== "");
        if (partie === "[verbes]") this.verbes.push({ formes: en, fr, sens, note: c[1] ?? "", cles: en.split(/[,/]/).map(Cle) });
        else this.mots.push({ en, fr, sens, son: c[1] ?? "", note: c[2] ?? "", cle: Cle(en) });
      }
    }
    Repondre(question, sur) {
      const deuxSens = est(R`\ben\s+(angl|am)`, question);
      question = Reparer(question);
      let m = trouve(Corrige, question), r;
      if (m) return this.Correction(parseInt(m.n.n.slice(0, 4), 10));
      if (est(Lecture, question) && this.textes.length) return this.Lire(Cle(question));
      m = trouve(Irregulier, question);
      if (m && (r = this.Formes(SansArticle(Cle(m.n.m)))) !== null) return r;
      m = trouve(Prononcer, question);
      if (m && (r = this.Chercher(m.n.m, true, true)).length) return this.Fiche(r);
      m = trouve(VersAnglais, question);
      if (m && !(sur && est(Defini, m.n.m))) {
        if ((r = this.Traduire(m.n.m, false, true)) !== null) return r;
        if (!sur && m.a.ordre && Trop(m.n.m)) return Limite;
      }
      m = trouve(VersFrancais, question);
      if (m) {
        r = this.Traduire(m.n.m, true, false) ?? (deuxSens ? this.Traduire(m.n.m, false, true) : null);
        if (r !== null) return r;
        if (!sur && m.a.ordre && Trop(m.n.m)) return Limite;
      }
      m = trouve(Sens, question);
      if (m && (r = this.Traduire(m.n.m, true, false)) !== null) return r;
      m = trouve(Traduis, question);
      return m ? this.Traduire(m.n.m, true, true) ?? (!sur && Trop(m.n.m) ? Limite : null) : null;
    }
    static AChercher(question) { // { mot, versFrancais } ; mot null si rien à chercher
      let versFrancais = true; question = Reparer(question);
      let m = trouve(VersFrancais, question); const rien = { mot: null, versFrancais: true };
      if (!m || !m.a.ordre) { m = trouve(Prononcer, question); if (m && !est(R`\b(en|in)\s+(anglais|américain|english)`, question)) return rien; }
      if (!m) { versFrancais = false; m = trouve(VersAnglais, question); if (!m || !m.a.ordre) return { mot: null, versFrancais }; }
      if (est(Defini, m.n.m)) return { mot: null, versFrancais };
      const mot = change(S`^((le|la|les|un|une|des|du|the|an?|to)\s+|l['’])`, m.n.m.trim().toLowerCase(), "");
      return { mot: mot.length > 2 && /^[\p{L}'’-]+$/u.test(mot) ? mot : null, versFrancais };
    }
    Chercher(texte, anglais, francais) {
      for (const cle of unique([Cle(texte), SansArticle(Cle(texte))])) {
        const r = this.mots.filter(x => (anglais && x.cle === cle) || (francais && x.sens.includes(cle)));
        if (r.length) return r;
      }
      const mot = SansArticle(Cle(texte));
      const proches = this.mots.map(x => ({ x, cles: [...(francais ? x.sens : []), ...(anglais ? [x.cle] : [])].filter(c => Proche(c, mot)) })).filter(p => p.cles.length).map(p => ({ x: p.x, d: Math.min(...p.cles.map(c => Distance(c, mot))) }));
      const moins = Math.min(...proches.map(p => p.d));
      return proches.filter(p => p.d === moins).map(p => p.x);
    }
    Traduire(texte, anglais, francais) {
      const cle = SansArticle(Cle(texte)), v = this.verbes.filter(x => (anglais && x.cles.includes(cle)) || (francais && x.sens.includes(cle)));
      const exacts = this.mots.some(x => (anglais && x.cle === cle) || (francais && x.sens.includes(cle))), r = v.length && !exacts ? [] : this.Chercher(texte, anglais, francais);
      if (!r.length && !v.length) return null;
      return [r.length ? this.Fiche(r) : null, v.length ? v.map(this.FicheVerbe).join("\n") : null].filter(x => x !== null).join("\n\n");
    }
    Fiche(l) { return l.slice(0, 4).map(x => x.en + " : " + x.fr + (x.son === "" ? "" : "\n" + SonAnglais(x.son)) + (x.note === "" ? "" : "\nÀ savoir : " + x.note + ".")).join("\n\n"); }
    FicheVerbe(v) { return "to " + v.formes.split(",")[0].split("/")[0].trim() + " : " + v.fr + "\nVerbe irrégulier : " + v.formes + (v.note === "" ? "" : "\nÀ savoir : " + v.note + "."); }
    Formes(cle) {
      let v = this.verbes.filter(x => x.cles.includes(cle));
      if (!v.length) v = this.verbes.filter(x => x.sens.includes(cle));
      return v.length ? v.map(this.FicheVerbe).join("\n\n") : null;
    }
    Lire(question) {
      const numero = /\d+/.exec(question), N = this.textes.length; let n = numero ? parseInt(numero[0], 10) : 0;
      if (n < 1 || n > N) {
        const niveau = /tres facile|debutant|basique|simple/.test(question) ? "très facile" : question.includes("facile") ? "facile" : question.includes("americain") ? "américain" : "";
        const choix = this.textes.map((t, i) => i + 1).filter(i => niveau === "" || this.textes[i - 1].niveau === niveau);
        n = choix[Math.floor(Math.random() * choix.length)];
      }
      const t = this.textes[n - 1];
      return "Texte " + n + " sur " + N + " (" + t.niveau + ") : " + t.titre + "\n\n" + t.en + "\n\nLis-le à voix haute, puis réponds :\n" + t.questions.replace(/\s*\([^)]*\)\s*/g, "\n").split("\n").filter(q => q.endsWith("?")).map(q => "• " + q + "\n").join("") + "\nPour la traduction et les réponses, écris : corrigé du texte " + n;
    }
    Correction(n) {
      const N = this.textes.length;
      return n < 1 || n > N ? "J'ai " + N + " textes, numérotés de 1 à " + N + "." : "Texte " + n + " : " + this.textes[n - 1].titre + "\n\n" + this.textes[n - 1].fr + "\n\nRéponses : " + this.textes[n - 1].questions;
    }
  }

  // ---------- Discussions.cs : ce que la personne dit d'elle. Reste sur le téléphone. ----------
  const Ordre = R`^\s*(retiens|note|souviens(-|\s)toi|rappelle(-|\s)toi|n['’]oublie\s+pas)\s+(bien\s+)?(que\s+|qu['’])(?<fait>\S.*)$`;
  const FaitSur = R`^\s*(je\s+m['’]appelle\s|j['’]ai\s+\d+\s+ans|(mon|ma|mes|notre|nos)\s.+\s(s['’]appelle(nt)?|préférée?s?\s+(est|sont|c['’]est))\s|(mon\s+(prénom|nom|âge|anniversaire)|ma\s+ville)\s+(est|c['’]est)\s)`;
  const FaitPossible = R`^\s*((mon|ma|mes|notre|nos)\s.+\s(est|sont|était)\s|j['’](aime|adore|habite)\s|je\s+(déteste|préfère|n['’]aime\s+pas|vis|travaille|joue|suis\s+(né|née|fan|un|une))\s)`;
  const Secret = R`mots?\s+de\s+passe|password|carte\s+bancaire|code\s+(pin|secret|bancaire)`;
  const SurMoi = R`(sais|connais|retiens|retenu|souviens|rappelles)([\s-]+\w+){0,2}\s+(de|sur)\s+moi\b`;
  const Dernieres = R`de\s+quoi\s+(on\s+a|a-t-on|avons-nous|nous\s+avons)\s+(déjà\s+)?(parlé|discuté)|(nos|notre)\s+(anciennes?\s+|dernières?\s+)?(discussions?|conversations?)`;
  const Passe = R`\b(on\s+a|a-t-on|nous\s+avons|avons-nous|je\s+t['’]ai|t['’]ai-je|tu\s+m['’]as|m['’]as-tu)\s+(déjà\s+)?(dit|parlé|discuté|demandé|raconté)\s+(à\s+propos\s+)?(sur|du|des|de|d['’])\s*(?<sujet>.+?)[\s?.!]*$`;
  const VidesD = new Set("je j me m moi mon ma mes tu te t toi ton ta tes il elle on nous notre nos vous le la les l un une des de d du a au aux et ou est es sont etait ai as c ce cet cette ca qu que qui quoi quel quelle quels quelles comment combien quand pourquoi s se sur dans en y dis dit sais sait connais souviens rappelle rappelles deja ne n donc alors stp".split(" "));
  const Interrogatifs = new Set("comment quel quelle quels quelles qui que qu quoi ou quand combien c est".split(" "));
  const Cles = t => unique(Mots(t).filter(m => !VidesD.has(m)).map(m => m === "prenom" || m === "nom" ? "appelle" : m === "ans" ? "age" : m).map(m => m.length > 3 ? finSans(m, "es") : m));
  const Contient = (mots, cles) => cles.every(c => mots.some(m => Proche(m, c)));
  const Liste = l => l.map(x => "• " + x).join("\n");
  const Court = s => { s = s.replace(/\s+/g, " ").trim(); return s.length > 160 ? s.slice(0, 160) + "…" : s; };
  function SujetFait(fait) {
    if (est(R`^\s*j['’]ai\s+\d+\s+ans`, fait)) return "age";
    if (est(R`^\s*(je\s+m['’]appelle|mon\s+(prénom|nom)\s)`, fait)) return "appelle";
    const m = trouve(R`^\s*(?<sujet>(mon|ma|mes|notre|nos)\s.+?\s)(s['’]appelle(nt)?|est|sont|c['’]est)\s`, fait);
    return Cles(m ? m.n.sujet : fait).join(" ");
  }
  class Discussions {
    constructor(stock) { this.stock = stock; this.faits = stock.lire("faits") ?? []; }
    Sauver() { this.stock.ecrire("faits", this.faits); }
    Noter(message, sur) {
      const ordre = trouve(Ordre, message);
      if (message.includes("?") || !(ordre || est(FaitSur, message) || (!sur && est(FaitPossible, message)))) return null;
      if (est(Secret, message)) return "Je ne retiens pas les mots de passe ni les codes. Pense aussi à supprimer cette conversation : elle est enregistrée sur ton PC.";
      const fait = (ordre ? ordre.n.fait : message).replace(/[\s.!]+$/, "").trim(), sujet = SujetFait(fait);
      this.faits = [fait, ...this.faits.filter(f => SujetFait(f) !== sujet)];
      this.Sauver();
      return "C'est noté, je m'en souviendrai : « " + fait + " ».";
    }
    Trouver(texte) {
      const cles = Cles(texte);
      if (!cles.length) return [];
      let bons = this.faits.filter(f => { const m = Cles(f); return cles.every(c => m.includes(c)); });
      if (!bons.length) bons = this.faits.filter(f => Contient(Cles(f), cles));
      const moins = Math.min(...bons.map(f => Cles(f).length));
      return bons.filter(f => Cles(f).length === moins).slice(0, 3);
    }
    Rappeler(question, toutes, actuelle) {
      if (est(SurMoi, question)) return this.faits.length ? "Voici ce que tu m'as dit :\n" + Liste(this.faits.slice(0, 10)) : "Tu ne m'as encore rien dit sur toi. Écris par exemple : « retiens que j'aime les corbeaux ».";
      const passe = trouve(Passe, question);
      if (passe) {
        const sujet = passe.n.sujet, cles = Cles(sujet), trouves = [];
        for (const c of toutes) for (let i = c.messages.length - 2; i >= 0 && trouves.length < 3; i--) {
          const m = c.messages[i], suite = c.messages[i + 1];
          if (m.role !== "moi" || suite.role !== "ia" || suite.texte === "" || est(Passe, m.texte)) continue;
          if (cles.length && Contient(Cles(m.texte + " " + suite.texte), cles)) trouves.push("Toi : " + Court(m.texte) + "\n   Moi : " + Court(suite.texte));
        }
        return trouves.length ? "Voici ce que je retrouve :\n" + Liste(trouves) : "Je ne retrouve rien sur « " + sujet + " » dans nos discussions.";
      }
      if (est(Dernieres, question)) {
        const titres = toutes.filter(c => c !== actuelle).slice(0, 5).map(c => c.titre);
        return titres.length ? "Nos dernières discussions :\n" + Liste(titres) : "C'est notre première discussion !";
      }
      const debut = Mots(question), demande = question.includes("?") || (debut.length > 0 && Interrogatifs.has(debut[0]));
      if (!demande || !debut.some(m => ["mon", "ma", "mes", "je", "j", "m", "moi"].includes(m))) return null;
      const bons = this.Trouver(question);
      return bons.length ? "Tu m'as dit : " + bons.map(f => "« " + f + " »").join(" ; ") + "." : null;
    }
    Oublier(message) {
      const m = trouve(R`^\s*oublie\s+(que\s+|qu['’])?(?<sujet>\S.*)$`, message), bons = m ? this.Trouver(m.n.sujet) : [];
      if (!bons.length) return null;
      this.faits = this.faits.filter(f => !bons.includes(f));
      this.Sauver();
      return "C'est oublié : " + bons.map(f => "« " + f + " »").join(" ; ") + ". La phrase reste dans notre conversation, que tu peux supprimer à gauche.";
    }
  }

  // ---------- Internet.cs ----------
  const Cherche = R`^\s*(re)?cherche(r|z)?(-moi)?\s+(sur\s+(internet|le\s+web|google|wikip[ée]dia)\s+)?(?<sujet>\S.*)$`;
  const Definition = R`^\s*(donne(-|\s)moi\s+)?(la\s+)?d[ée]finition\s+(du\s+mot\s+|de\s+la\s+|de\s+l['’]|du\s+|des\s+|de\s+|d['’])(?<mot>.+?)[\s?.!]*$`;
  const Debut = R`^(c['’]est\s+(quoi|qui)|qu['’]est[\s-]ce\s+qu(e|['’])|est[\s-]ce\s+qu(e|['’])|qui\s+(est|était|sont|a)|que\s+(veut\s+dire|signifie)|quel(le)?s?\s+(est|sont|était)|parle(-|\s)moi|explique((-|\s)moi)?|combien|comment|pourquoi|quand|où\s+(est|se\s+trouve)|des\s+infos\s+sur|de\s+la|de\s+l['’]|du|des|de|d['’]|les|le|la|l['’]|une|un)(?<=['’])\s*|^(c['’]est\s+(quoi|qui)|qui\s+(est|était|sont|a)|que\s+(veut\s+dire|signifie)|quel(le)?s?\s+(est|sont|était)|qu['’]est[\s-]ce\s+que|est[\s-]ce\s+que|parle(-|\s)moi|explique((-|\s)moi)?|combien|comment|pourquoi|quand|où\s+(est|se\s+trouve)|des\s+infos\s+sur|de\s+la|du|des|de|les|le|la|une|un)\s+`;
  const Politesse = R`^\s*(est[\s-]ce\s+que\s+)?(tu\s+(connais|sais|peux\s+me\s+(dire|parler\s+d(e|u|es)))|dis(-|\s)moi|(je\s+(veux|voudrais)|j['’]aimerais)\s+(savoir|conna[iî]tre))\s+(ce\s+qu(['’]est|e\s+c['’]est(\s+qu(e|['’]))?)\s*)?(?=\S)`;
  const Interrogation = R`^\s*(qui|que|quoi|quel(le)?s?|combien|comment|pourquoi|quand|où|c['’]est\s+(quoi|qui)|qu['’]est|d['’]où|parle(-|\s)moi|explique)\b`;
  const Toi = R`\b(tu|t|te|toi|ton|ta|tes|vas)\b`, Perso = R`\b(je|j|me|m|moi|mon|ma|mes|on|nous|notre|nos)\b`;
  const VidesI = new Set("un une le la les de des du d l et ou en au aux a dans sur pour par avec sans ce cet cette ces c est sont etait a ete qui que qu quoi quel quelle quels quelles comment pourquoi quand combien il elle ils elles se s y ne n pas plus tout tous toute tres trop bien si mais donc fait faire truc chose dit dire je j tu t on me m te moi toi mon ma mes ton ta tes trouve temps grand grande petit petite invente ecrit realise peint chante cree fonctionne forme".split(" "));
  const NomCache = R`^\s*(quel(le)?s?\b|où\b|qui\s+(?!([ée]tait|est|sont)\s+(?!(le|la|les)\s|l['’])))`;
  class TropDeDemandes extends Error {} class PasDeReseau extends Error {}
  const Importants = t => unique(Mots(t).filter(m => !VidesI.has(m)).map(m => m.length > 5 ? m.slice(0, 5) : finSans(m, "se")));
  function Ressemble(titre, texte) {
    const a = Cle(titre), b = Cle(texte), ch = s => s.replace(/\D/g, "");
    return ch(a) === ch(b) && Distance(a, b) <= Math.floor(Math.max(a.length, b.length) / 4);
  }
  function ParleDePage(p, autreNom, sujet, nomCache) {
    const demandes = Importants(sujet);
    if (!demandes.length) return Ressemble(p.title, sujet);
    const titre = Importants(p.title.replace(/\(.*?\)/g, ""));
    const noms = [...titre, ...Importants((autreNom.toLowerCase().match(/[\p{L}\p{N}\p{Mn}_]+/gu) ?? []).filter(m => sujet.toLowerCase().includes(m)).join(" "))];
    if (!nomCache && !noms.some(n => demandes.includes(n))) return false;
    const page = new Set([...noms, ...Importants(p.title + " " + p.extract)]), trouves = demandes.filter(d => page.has(d)).length;
    return trouves * 3 >= demandes.length * 2 || (titre.length > 0 && titre.every(t => demandes.includes(t)) && trouves * 2 >= demandes.length);
  }
  function Definitions(texte, langue = "Français") {
    const r = []; let nature = null, francais = false, utile = 0;
    for (const brute of (texte ?? "").split("\n")) {
      const ligne = brute.trim(), t = /^(=+)\s*(.+?)\s*=+$/.exec(ligne);
      if (t) {
        if (t[1].length === 2) francais = t[2] === langue;
        nature = francais && /^(Nom commun|Verbe|Adjectif|Adverbe|Préposition|Conjonction|Interjection|Pronom|Article|Locution|Noun|Verb|Adjective|Adverb|Preposition|Interjection|Phrase)/.test(t[2]) ? t[2] : null;
        utile = 0;
      } else if (nature !== null && ligne !== "" && ++utile === 2) r.push(nature + " : " + ligne);
      if (r.length === 3) break;
    }
    return r.join("\n");
  }
  const pause = (ms, stop) => new Promise((ok, non) => { const t = setTimeout(ok, ms); stop?.addEventListener("abort", () => { clearTimeout(t); non(new DOMException("", "AbortError")); }); });
  const Internet = {
    EstDemandee: q => est(Cherche, q) || est(Definition, q),
    Demande(q) { const m = trouve(Cherche, q); return change(Politesse, m ? m.n.sujet : q, "").trim(); },
    Sujet(question) {
      const m = trouve(Cherche, question);
      let s = change(Politesse, (m ? m.n.sujet : question).replace(/[\s?!.…]+$/, ""), "").trim();
      for (let av = null; av !== s;) { av = s; s = change(Debut, s, "").trim(); }
      return s;
    },
    Mot(q) { const m = trouve(Definition, q); return m ? m.n.mot.trim().toLowerCase() : ""; },
    EstUnSujet(question) {
      if (Internet.EstDemandee(question)) return true;
      const s = change(Politesse, question, "");
      return !est(Toi, s) && (est(Interrogation, s) || !est(Perso, s)) && Importants(Internet.Sujet(s)).length > 0;
    },
    async Chercher(question, stop) {
      const mot = Internet.Mot(question);
      if (mot !== "") {
        let p = await LireMot(mot, stop);
        const voisin = p === null ? await TitreProche("fr.wiktionary.org", mot, stop) : null;
        if (voisin !== null) p = await LireMot(voisin, stop);
        const d = p === null ? "" : Definitions(p.extract);
        if (d !== "") return Compris(voisin) + p.title + "\n" + d + "\n\n(Source : Wiktionnaire, " + p.fullurl + ")";
      }
      const sujet = mot !== "" ? mot : Internet.Sujet(question);
      if (sujet === "") return null;
      const poli = change(Politesse, question, ""), nomCache = Internet.EstDemandee(question) || est(NomCache, poli), r = await LireSujet(sujet, stop);
      let page = Meilleure(r, sujet, nomCache), corrige = null;
      const f = trouve(R`^.*(\b(une?|les?|la|des?|du|aux?)\s+|\b[ld]['’]\s*)(?<fin>.+)$`, sujet), fin = f ? f.n.fin : "";
      if (page === null && (Internet.EstDemandee(question) || est(Interrogation, poli)) && Importants(fin).length) page = Meilleure(await LireSujet(fin, stop), sujet, nomCache);
      if (r.searchinfo && (r.searchinfo.totalhits ?? 0) < 20 && (page === null || !Ressemble(page.title, sujet))) {
        corrige = await TitreProche("fr.wikipedia.org", sujet, stop) ?? r.searchinfo.suggestion ?? null;
        const autre = corrige === null ? null : Meilleure(await LireSujet(corrige, stop), corrige, nomCache);
        if (autre === null) corrige = null; else page = autre;
      }
      return page === null ? null : Compris(corrige) + page.extract.trim() + "\n\n(Source : Wikipédia, « " + page.title + " », " + page.fullurl + ")";
    },
    async ChercherAnglais(mot, versFrancais, stop) {
      if (versFrancais) {
        const p = await LireMot(mot, stop), d = p === null ? "" : Definitions(p.extract, "Anglais");
        if (d === "") return null;
        const son = /\\([^\\\n]+)\\(, \\[^\\\n]+\\)* \(États-Unis\)/.exec(p.extract.slice(p.extract.indexOf("== Anglais ==")));
        return mot + " (anglais)\n" + d + (son ? "\n" + SonAnglais(son[1]) : "") + "\n\n(Source : Wiktionnaire, " + p.fullurl + ")";
      }
      const f = await LireMot(mot, stop, "en");
      const sens = f === null ? "" : Definitions(f.extract, "French").replaceAll("Noun :", "Nom :").replaceAll("Verb :", "Verbe :").replaceAll("Adjective :", "Adjectif :").replaceAll("Adverb :", "Adverbe :");
      return sens === "" ? null : mot + " en anglais\n" + sens + "\n\n(Source : Wiktionnaire en anglais, " + f.fullurl + ")";
    },
    Avertissement(e) {
      if (e instanceof TropDeDemandes) return "⚠ J'ai fait trop de recherches à la suite, et Wikipédia me demande de patienter. Réessaie dans une minute ou deux.";
      if (e instanceof PasDeReseau) return "⚠ Pas d'accès à Internet. J'en ai besoin pour répondre à cette demande.\n\nVérifie ta connexion, puis renvoie ton message. En attendant, je peux toujours répondre avec mes leçons.";
      return "⚠ Le site que je consulte ne répond pas. J'ai besoin d'Internet pour cette demande : réessaie dans un instant ou vérifie ta connexion.";
    }
  };
  const Compris = c => c === null ? "" : "J'ai compris : « " + c + " ».\n\n";
  function Meilleure(r, sujet, nomCache) {
    const autre = p => (r.search ?? []).filter(s => s.title === p.title).map(s => s.redirecttitle ?? "").join(" "), exact = p => !nomCache && Cle(p.title) === Cle(sujet) ? 0 : 1;
    return (r.pages ?? []).slice().sort((a, b) => exact(a) - exact(b) || a.index - b.index).find(p => (p.extract ?? "").trim() !== "" && ParleDePage(p, autre(p), sujet, nomCache)) ?? null;
  }
  const LireSujet = (sujet, stop) => { const s = encodeURIComponent(sujet); return LireApi("fr.wikipedia.org", "generator=search&gsrlimit=3&prop=extracts|info&exintro=1&explaintext=1&exsentences=3&exlimit=max&inprop=url&gsrsearch=" + s + "&list=search&srlimit=3&srprop=redirecttitle&srinfo=suggestion|totalhits&srsearch=" + s, stop); };
  const LireMot = async (mot, stop, langue = "fr") => ((await LireApi(langue + ".wiktionary.org", "prop=extracts|info&explaintext=1&inprop=url&redirects=1&titles=" + encodeURIComponent(mot), stop)).pages ?? []).find(p => p.extract !== undefined) ?? null;
  async function TitreProche(site, texte, stop) {
    const lu = await Telecharger("https://" + site + "/w/api.php?action=opensearch&format=json&limit=3&profile=fuzzy&search=" + encodeURIComponent(texte), stop);
    return Array.isArray(lu) && lu.length > 1 ? lu[1].find(t => Ressemble(t, texte)) ?? null : null;
  }
  async function Telecharger(adresse, stop) {
    const limite = new AbortController(), arret = () => limite.abort(), t = setTimeout(arret, 8000);
    stop?.addEventListener("abort", arret);
    try {
      let r;
      try { r = await fetch(adresse + "&origin=*", { signal: limite.signal, credentials: "omit", referrerPolicy: "no-referrer" }); }
      catch (e) { throw e.name === "AbortError" ? e : new PasDeReseau(); }
      if (r.status === 429) throw new TropDeDemandes();
      if (!r.ok) throw new Error("site en panne");
      return await r.json();
    } finally { clearTimeout(t); stop?.removeEventListener("abort", arret); }
  }
  async function LireApi(site, demande, stop) {
    const adresse = "https://" + site + "/w/api.php?action=query&format=json&formatversion=2&" + demande;
    let lu = await Telecharger(adresse, stop);
    if (lu.error) { await pause(1500, stop); lu = await Telecharger(adresse, stop); }
    if (lu.error) throw new Error("site surchargé");
    return lu.query ?? {};
  }

  // ---------- Web.cs : recherche sur tout le web (Firecrawl), lecture des pages, choix de la phrase qui répond ----------
  class LimiteWeb extends Error {}
  const Web = (() => {
    const Vides = new Set("un une le la les de des du d l et ou en au aux a dans sur pour par avec sans ce cet cette ces c est sont etait a ete qui que qu quoi quel quelle quels quelles comment pourquoi quand combien il elle ils elles se s y ne n pas plus tout tous toute tres trop bien si mais donc fait faire truc chose dit dire je j tu t on me m te moi toi mon ma mes ton ta tes trouve temps grand grande petit petite invente ecrit realise peint chante cree fonctionne forme cherche recherche internet nombre nb faut met mettre peut doit dure durer duree coute cout prix age pese poids".split(" ")), Racines = t => unique(Mots(t).filter(m => !Vides.has(m)).map(m => m.length > 5 ? m.slice(0, 5) : finSans(m, "se")));
    const Prix = 1, Date_ = 7, Compte = 8, Chiffres = 9, Faire = 10;
    const Genres = [
      [R`quel\s+âge|durée\s+de\s+vie|combien\s+d['’e]\s*(temps|années|jours|heures|minutes)|combien\s+.*\bvi(t|vent)\b`, R`(\d+([.,]\d+)?|une?|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|douze|quinze|vingt|trente|cent|mille)\s*(à\s+\d+\s*)?(ans?|jours?|heures?|h|min|minutes?|mois|semaines?|secondes?)(?!\p{L})`],
      [R`combien\s+(ça\s+)?co[uû]t|prix|tarif`, R`\d\s*(€|euros?|\$|dollars?)`],
      [R`calorie`, R`\d\s*(k?cal|calories?)`],
      [R`combien\s+(ça\s+)?p[eè]se|poids`, R`\d\s*(kg|kilos?|kilogrammes?|g|grammes?|tonnes?)(?!\p{L})|tonnes?`],
      [R`vitesse`, R`\d\s*(km|kilomètres?|m/s|mètres?)`],
      [R`taille|hauteur|distance|longueur|mesure|profondeur`, R`\d\s*(km|kilomètres?|m|mètres?|cm)(?!\p{L})`],
      [R`température|quels?\s+degrés`, R`\d\s*(°|degrés?)`],
      [R`^\s*(en\s+quelle\s+année|quand|quelle\s+(est\s+la\s+)?date|depuis\s+quand)|\bquand\b`, R`(janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre)|\b(1[0-9]|20)\d\d\b`],
      [R`combien|\bnombre|\bnb\b|quel\s+(est\s+le\s+)?record`, R`\d|(?<!\p{L})(deux|trois|quatre|cinq|six|sept|huit|neuf|dix|douze)(?!\p{L})`],
      [R`pourquoi|à\s+cause`, R`(?<!\p{L})(car|parce|raisons?|causes?|causée?s?|grâce|pour|permet|permettent|due?s?|afin|provoqu\p{L}*|expliqu\p{L}*|lorsque?|quand)(?!\p{L})`],
      [R`^\s*comment\s+((je|on|tu)\s+)?((peux|peut|dois|doit|fais|fait)\s+(-?on\s+)?)?(l['’]|le\s|la\s|les\s|se\s|s['’]|bien\s|mieux\s|en\s)?\s*(faire|\p{L}+(er|ir|re))(?!\p{L})`, R`\p{L}{2,}(ez|er|ir)(?!\p{L})|(?<!\p{L})(faire|mettre|prendre|mets|prends|utilise)`]
    ];
    const Qui = R`^\s*(qui|c['’]est\s+qui)\b`, QuiFonction = R`^\s*(c['’]est\s+)?qui\s+(?!(est|était|sont)\s+(?!(le|la|les)\s|l['’]))`, Interroge = R`\?\s*$|^\s*(qui|que|quoi|quel(le)?s?|combien|comment|pourquoi|quand|où|est[\s-]ce|c['’]est|qu['’]est|d['’]où|à\s+quel|en\s+quel|depuis)\b`, Exclu = R`cookie|newsletter|inscri(vez|re)|abonnez|cliquez|découvrez|retrouvez|livraison|panier|promo|publicité|connectez|lire aussi|voir aussi|notre (boutique|site|guide|article)|dans cet article|partagez|javascript|tous droits|sommaire|commentaires?\b|©`, English = R`\b(the|and|you|your|with|of|is|are|this|from|on)\b`, Vague = R`^(il|elle|ils|elles|ce|cet|cette|ces|cela|ça|c['’]est|son|sa|ses|leurs?|celui-ci|celle-ci)(?!\p{L})`, Moyenne = R`(?<!\p{L})(atteint|atteindre|atteignent|jusqu|en\s+moyenne|environ|généralement|entre)(?!\p{L})`, Plus = R`(?<!\p{L})(le|la|les)\s+(plus|moins)\s`, Vendu = R`(?<!\p{L})(se\s+(vend|trouve|loue)|vendue?s?|co[uû]te(nt)?|affiche|à\s+partir\s+de|proposée?s?)(?!\p{L})`, EstLePlus = R`(?<!\p{L})(est|sont)\s+(actuellement\s+)?(le|la|les)\s+plus|(le|la)\s+plus\s.*\s(est|sont)(?!\p{L})`, Titre = R`^(comment|pourquoi|combien|quand|quel|qui)(?!\p{L})`, Anecdote = R`^(en|le \d+\p{L}* \p{L}+) \d{4}`, PeuSur = R`reddit|dailymotion|quora|tiktok`, Mot = S`(?<!\p{L})\p{Ll}{2,}`, Nom = S`(?<=[\p{L},;:»)] )\p{Lu}\p{L}+`, Annee = R`\b(1\d|20)\d\d\b`, Nombre = R`\d+([.,]\d+)?`, Meteo = R`^(?=.*(\bmétéo\b|\bmeteo\b|temps\s+(fait|va|il\s+fait)|\b(il\s+)?(fait|va)\s+(\p{L}+\s+)?(beau|froid|chaud|pleuvoir|neiger)\b|\bpleut\b|\bneige\b)).*\s(à|a|au|aux|en|sur|dans)\s+(?!(l['’]|le\s|la\s|ce\s|mon|ma|ton)|(ce|cet|cette|quel|moi|toi|france|été|hiver)\b)\p{L}{3,}|^\s*(la\s+|quelle\s+)?m[ée]t[ée]o\s+(à\s+|a\s+|de\s+|du\s+)?(?!(demain|jour|aujourd|soir|matin|week|semaine|ce|cette|la|le|chez|stp|dehors|de|du)(?!\p{L}))\p{L}{3,}`, Passager = R`aujourd|demain|hier\b|ce\s+soir|maintenant|actuel|en\s+ce\s+moment|météo|temps\s+(fait|il)|prix|coûte?|coute|tarif|quel\s+âge|dernier|dernière|score|gagné|classement|sort(ira)?\b|président|maire|ministre|habitants|quelle\s+heure|20\d\d`, Coupe = S`(?<=[.!?…])\s+(?=[\p{Lu}\d«"À])|\s+[·・]\s+`, Etape = R`^(étapes?|step|préparation|réalisation|méthodes?|instructions|\d+[.)\s])(?!\p{L})`, Action = R`^(\p{L}+['’\-\s,]+){0,3}?\p{L}*(ez|er|ir|re)(?!\p{L})|^(mets|mélange|ajoute|verse|prends|fais|faites|utilise|rince|laisse)(?!\p{L})`, Chiffre = S`^\d+[.)]?\s+(?=\p{Lu})`;
    const Propre = t => t.replace(/\s+/g, " ").trim(), Hote = u => u.replace(/^https?:\/\/(www\.)?/, "").split("/")[0], Adresse = u => u.replace(/[?#].*$/, "");
    function Phrases(texte) {
      const r = []; let titre = "", bloc = 0;
      const t = (texte ?? "").replace(/\[?\[\[?[^\]]{1,12}\]\]?\]?\([^)]*\)/g, m => m.startsWith("[[") ? "" : m).replace(/!\[[^\]]*\]\([^)]*\)/g, " ").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, "").replace(/\\\n?/g, " ").replace(/https?:\/\/\S+/g, " ").replace(/\*\*|__|`/g, "").replace(/(^|[\s(])_([^_\n]+)_/g, "$1$2");
      for (const brute of t.split("\n")) {
        let l = Propre(brute);
        if (l === "" || /^[|\s:-]+$/.test(l)) { bloc++; continue; }
        if (l[0] === "#") { titre = l.replace(/^#+\s*/, ""); bloc++; continue; }
        const table = l[0] === "|";
        if (table) { const c = l.split("|").map(x => x.trim()).filter(x => x !== "" && x !== "-"); if (c.length < 2) continue; l = c[0] + " : " + c.slice(1).join(" · "); bloc++; }
        l = l.replace(/^([-*•]|[0-9]+[.)])\s+/, "");
        for (const p of table ? [l] : coupe(Coupe, l)) { const s = p.trim(); if (s) r.push({ s, titre, bloc, table, coupe: /(\.\.\.|…)$/.test(s) }); }
      }
      return r;
    }
    const Nombres = s => (s.match(/[0-9]+([.,][0-9]+)?/g) ?? []).map(n => n.replace(",", "."));
    const Citer = l => "\n\n(Source" + (l.length > 1 ? "s" : "") + " : " + l.map(Adresse).join(" ; ") + ")";
    function Choisir(question, sites) {
      const cles = Racines(question), genre = Genres.findIndex(g => est(g[0], question)), qui = est(Qui, question), chiffres = genre >= 0 && genre < Chiffres, explique = genre >= Chiffres && !qui, leplus = est(Plus, question);
      if (!cles.length) return null;
      const attendu = genre < 0 ? null : Genres[genre][1];
      const mesures = s => genre === Date_ ? tous(Annee, s).map(m => m.v) : genre === Compte ? Nombres(s) : tous(attendu, s).flatMap(m => Nombres(/[0-9.,]*$/.exec(s.slice(0, m.i + 1))[0] + m.v.slice(1)));
      const tout = sites.map((site, rang) => Phrases(site.description).map((p, i) => ({ ...p, i, rang, site, rac: new Set(Racines(p.s)), autour: new Set(Racines(site.title + " " + p.titre)) }))), plat = tout.flat();
      if (!plat.length) return null;
      const poids = cles.map(k => plat.some(p => p.rac.has(k)) ? 1 : .4), total = poids.reduce((a, b) => a + b, 0);
      for (const p of plat) {
        let c = 0; cles.forEach((k, i) => { c += poids[i] * (p.rac.has(k) ? 1 : p.autour.has(k) ? .6 : 0); });
        p.couvre = c / total;
        let n = p.couvre - .04 * p.rang;
        if (attendu) n += est(attendu, p.s) ? .4 : -.4;
        if (qui) n += tous(Nom, p.s).some(m => !cles.includes(Racines(m.v)[0])) ? .3 : -.3;
        if (chiffres) { const mes = mesures(p.s); if (mes.length) n += .15 * Math.min(2, tout.filter((l, r) => r !== p.rang && l.some(q => mesures(q.s).some(z => mes.includes(z)))).length); }
        if (p.coupe) n -= .15;
        if (p.table) n -= .15;
        if (p.s.length < 25) n -= .3;
        if (/[?:]$/.test(p.s)) n -= .6;
        if (est(Titre, p.s)) n -= .5;
        if (est(Vague, p.s)) n -= .1;
        if (est(Anecdote, p.s) && genre !== Date_) n -= .2;
        if (tous(Mot, p.s).length < 4) n -= .3;
        if (est(PeuSur, p.site.url)) n -= .4;
        if (chiffres && est(Moyenne, p.s)) n += .15;
        if (genre === Prix && est(Vendu, p.s)) n += .25;
        if (leplus && est(EstLePlus, p.s)) n += .25;
        if (est(Exclu, p.s)) n -= .5;
        if (tous(English, p.s).length > 2) n -= 1;
        p.note = n;
      }
      const tri = plat.slice().sort((a, b) => b.note - a.note), m1 = tri[0];
      if (m1.couvre < .5 || m1.note < .6) return null;
      const longueur = explique ? 380 : 240;
      const suite = m => {
        let s = m.s; const l = tout[m.rang];
        for (let i = m.i + 1; i < l.length && l[i].bloc === m.bloc && s.length < Math.floor(longueur / 2) && s.length + l[i].s.length < longueur && !l[i].coupe && !/[?:]$/.test(l[i].s) && !est(Exclu, l[i].s); i++) s += " " + l[i].s;
        s = s.length > 500 ? s.slice(0, 500).replace(/\s+\S*$/, "") + "…" : s.replace(/\s*(\.\.\.|…)$/, "…").replace(/\s+([.,])/g, "$1").replace(/,{2,}/g, "");
        return est(Vague, m.s) ? (m.site.title ?? "").split(/ [-–—|:•] /)[0].trim() + " : " + s : s;
      };
      const sources = [m1], textes = [suite(m1)], nouveau = q => sources.length < 3 && !sources.some(s => Hote(s.site.url) === Hote(q.site.url));
      if (chiffres) { const mes = mesures(m1.s); for (const l of tout) { const q = l.find(z => z.rang !== m1.rang && z.couvre >= .5 && mesures(z.s).some(x => mes.includes(x))); if (q && nouveau(q) && !est(PeuSur, q.site.url)) sources.push(q); } }
      else if (explique) for (const q of tri) if (q.note > m1.note - .35 && q.note > .8 && nouveau(q)) { sources.push(q); textes.push(suite(q)); }
      return (textes.length > 1 ? textes.map(x => "• " + x).join("\n") : textes[0]) + Citer(sources.map(s => s.site.url));
    }
    function Etapes(question, page) {
      const cles = Racines(question), groupes = []; let g = null, titre = "";
      const t = (page ?? "").replace(/!\[[^\]]*\]\([^)]*\)/g, " ").replace(/\[([^\]]*)\]\([^)]*\)/g, "\u0001$1").replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, "").replace(/\\\n?/g, " ").replace(/\*\*|__|`/g, "");
      for (const brute of t.slice(0, 60000).split("\n")) {
        let l = Propre(brute);
        if (l === "") continue;
        if (l[0] === "#") { const h = l.replace(/^[#\s]+/, ""); if (!(est(Etape, h) && g && g.sous)) g = null; titre = h; continue; }
        const puce = /^([-*•]|[0-9]+[.)])\s+/.test(l), sous = est(Etape, titre);
        l = l.replace(/^([-*•]|[0-9]+[.)]?)\s+/, "").replace(Chiffre, "");
        if (!puce && !sous) { g = null; continue; }
        if (l.startsWith("\u0001") || l.length < 25 || l.length > 700 || est(Exclu, l) || l.endsWith("?")) continue;
        if (!g) groupes.push(g = { sous, titre, total: 0, items: [] });
        g.total++; l = l.replaceAll("\u0001", "");
        if (est(Action, l)) g.items.push(l);
      }
      const note = x => { const r = Racines(x.titre + " " + x.items.join(" ")); return Math.min(x.items.length, 6) + (x.sous ? 3 : 0) + 3 * cles.filter(k => r.includes(k)).length; };
      const m = groupes.filter(x => x.items.length > 2 && x.items.length * 5 >= x.total * 3).sort((a, b) => note(b) - note(a))[0];
      return m ? m.items.slice(0, 6).map((s, i) => (i + 1) + ") " + (s.length > 170 ? /^.{40,170}?[.!](?=\s|$)/.exec(s)?.[0] ?? s.slice(0, 165).replace(/\s+\S*$/, "") + "…" : s)).join("\n") : null;
    }
    let reprise = 0; // limite du jour atteinte : inutile de redemander avant
    const Epuise = () => { const m = Math.ceil((reprise - Date.now()) / 60000); return new LimiteWeb("⚠ J'ai utilisé toutes mes recherches web gratuites pour le moment, et Wikipédia ne m'a pas donné la réponse. Réessaie dans environ " + (m > 90 ? Math.ceil(m / 60) + " heures" : m + (m > 1 ? " minutes" : " minute")) + "."); };
    async function Demander(action, corps, stop) {
      if (Date.now() < reprise) throw Epuise();
      const limite = new AbortController(), arret = () => limite.abort(), t = setTimeout(arret, 20000);
      stop?.addEventListener("abort", arret);
      try {
        let r;
        try { r = await fetch("https://api.firecrawl.dev/v2/" + action, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps), signal: limite.signal, credentials: "omit", referrerPolicy: "no-referrer" }); }
        catch (e) { throw e.name === "AbortError" ? e : new PasDeReseau(); }
        if (r.status === 429) { const s = (await r.json().catch(() => null))?.retry_after_seconds ?? 0; reprise = Date.now() + 1000 * Math.min(86400, Math.max(60, s)); throw Epuise(); }
        if (!r.ok) throw new Error("service en panne");
        return (await r.json()).data ?? {};
      } finally { clearTimeout(t); stop?.removeEventListener("abort", arret); }
    }
    async function Chercher(question, stop) {
      const sites = ((await Demander("search", { query: question, limit: 5, country: "FR", safe: true, excludeDomains: "linkedin.com instagram.com tiktok.com x.com twitter.com facebook.com youtube.com pinterest.com dailymotion.com reddit.com quora.com".split(" ") }, stop)).web ?? []).filter(s => s.url && /^https?:\/\//.test(s.url));
      const faire = Genres.findIndex(g => est(g[0], question)) === Faire, choix = Choisir(question, sites);
      if (choix !== null && !faire) return choix;
      const cles = Racines(question), n = s => { const r = Racines(s.title ?? ""); return cles.filter(k => r.includes(k)).length; };
      const site = sites.filter(s => !/wikipedia\.org|\.pdf/.test(s.url)).sort((a, b) => n(b) - n(a))[0];
      if (!site) return choix;
      let page;
      try { page = (await Demander("scrape", { url: site.url, formats: ["markdown"], onlyMainContent: true, timeout: 15000 }, stop)).markdown; }
      catch (e) { if (stop?.aborted) throw e; return choix; }
      const etapes = faire ? Etapes(question, page) : null;
      return etapes !== null ? etapes + Citer([site.url]) : choix ?? Choisir(question, [{ url: site.url, title: site.title, description: page?.slice(0, 60000) }]);
    }
    const WebDabord = q => est(Meteo, q) || (est(Interroge, q) || Internet.EstDemandee(q)) && (Genres.some(g => est(g[0], q)) || est(QuiFonction, q));
    async function Repondre(message, stop) {
      if (est(Secret, message)) return null;
      const question = Masquer(message), demande = Internet.Demande(question), webDabord = Internet.Mot(question) === "" && !/wikip[ée]dia/i.test(question) && WebDabord(question);
      let souci = null;
      for (const web of webDabord ? [true, false] : est(Interroge, question) || Internet.EstDemandee(question) ? [false, true] : [false]) {
        try { const r = web ? await Chercher(demande, stop) : await Internet.Chercher(question, stop); if (r !== null) return !webDabord || !souci ? r : (souci instanceof LimiteWeb ? "⚠ J'ai utilisé toutes mes recherches web gratuites pour le moment. Voici seulement ce que dit Wikipédia :\n\n" : "⚠ La recherche web n'a pas marché. Voici seulement ce que dit Wikipédia :\n\n") + r; }
        catch (e) { if (stop?.aborted) throw e; souci ??= e; }
      }
      if (souci) throw souci;
      return null;
    }
    return { Repondre, Choisir, Etapes, WebDabord, Meteo, Passager };
  })();

  // ---------- Memoire.cs : les pages déjà trouvées ----------
  class Memoire {
    constructor(stock) { this.stock = stock; this.souvenirs = new Map(Object.entries(stock.lire("souvenirs") ?? {})); }
    Cle(question) { const mot = Internet.Mot(question); return (mot !== "" ? "definition " : "") + Cle(mot !== "" ? mot : Internet.Sujet(question)); }
    Chercher(question) { return this.souvenirs.get(this.Cle(question)) ?? null; }
    Retenir(question, reponse) {
      const cle = this.Cle(question);
      if (cle === "") return;
      this.souvenirs.delete(cle); this.souvenirs.set(cle, reponse);
      while (this.souvenirs.size > 300) this.souvenirs.delete(this.souvenirs.keys().next().value); // la place est limitée sur un téléphone
      this.Sauver();
    }
    Oublier(question) {
      const m = trouve(R`^\s*oublie\s+(?<sujet>\S.*)$`, question);
      if (!m) return null;
      const sujet = m.n.sujet.trim();
      if (!this.souvenirs.delete(this.Cle(sujet))) return "Je n'avais rien retenu sur « " + sujet + " ».";
      this.Sauver();
      return "C'est oublié : " + sujet + ".";
    }
    Sauver() { this.stock.ecrire("souvenirs", Object.fromEntries(this.souvenirs)); }
  }

  // ---------- Pensee.cs : le mini-cerveau (réponse seulement, en gardant les calculs déjà faits) ----------
  const SIGNES = "\n abcdefghijklmnopqrstuvwxyz0123456789àâçéèêëîïôùûüœ.,?!:;'+-×*/=>()%\"§|";
  class Pensee {
    constructor(tampon) {
      const f = new Lecteur(tampon);
      if (f.texte() !== "CrowAI-pensee-1") throw new Error("pensee.bin vient d'une autre version.");
      this.D = f.entier(); this.L = f.entier(); this.T = f.entier(); this.Max = f.entier(); f.entier(); f.bit();
      const { D: d, L: l } = this, n = (80 + this.Max) * d + l * (12 * d * d + 2 * d) + d;
      this.P = new Float32Array(f.octets(n * 4).slice().buffer);
    }
    static Propre(q) { return [...q.trim().toLowerCase().replaceAll("’", "'").replaceAll("−", "-").replaceAll("÷", "/")].filter(c => !"|§\n".includes(c) && SIGNES.includes(c)).join(""); }
    Normer(x, g) { const { D: d, P } = this; let c = 0; for (let i = 0; i < d; i++) c += x[i] * x[i]; const n = 1 / Math.sqrt(c / d + 1e-5), y = new Float32Array(d); for (let i = 0; i < d; i++) y[i] = x[i] * n * P[g + i]; return y; }
    Mul(a, w, m, y) { const P = this.P; for (let i = 0; i < a.length; i++) { const v = a[i]; if (v !== 0) for (let j = 0, o = w + i * m; j < m; j++) y[j] += v * P[o + j]; } return y; }
    Avancer(mot, t, garde) { // une lettre de plus
      const { D: d, L: l, T: tetes, P } = this, dt = d / tetes, e = 1 / Math.sqrt(dt), x = new Float32Array(d);
      for (let i = 0; i < d; i++) x[i] = P[mot * d + i] + P[(80 + t) * d + i];
      for (let c = 0; c < l; c++) {
        const W = (80 + this.Max) * d + c * (12 * d * d + 2 * d), g = W + 12 * d * d, q = this.Mul(this.Normer(x, g), W, 3 * d, new Float32Array(3 * d)), y = new Float32Array(d);
        garde[c].push(q);
        for (let k = 0; k < tetes; k++) {
          const s = garde[c].map(z => { let v = 0; for (let i = 0; i < dt; i++) v += q[k * dt + i] * z[d + k * dt + i]; return v * e; }), m = Math.max(...s);
          let tot = 0; for (let j = 0; j <= t; j++) tot += s[j] = Math.exp(s[j] - m);
          for (let j = 0; j <= t; j++) for (let i = 0, v = s[j] / tot, z = garde[c][j]; i < dt; i++) y[k * dt + i] += v * z[2 * d + k * dt + i];
        }
        this.Mul(y, W + 3 * d * d, d, x);
        const h = this.Mul(this.Normer(x, g + d), W + 4 * d * d, 4 * d, new Float32Array(4 * d));
        for (let i = 0; i < h.length; i++) if (h[i] < 0) h[i] = 0;
        this.Mul(h, W + 8 * d * d, d, x);
      }
      return x;
    }
    async Repondre(question, morceau, stop) {
      const debut = [...Pensee.Propre(question) + "|"].map(c => SIGNES.indexOf(c)), d = this.D, fin = this.P.length - d;
      if (debut.length > this.Max - 40) return null;
      const garde = Array.from({ length: this.L }, () => []); let x, texte = "";
      debut.forEach((m, t) => { x = this.Avancer(m, t, garde); });
      for (let n = debut.length; n < this.Max; n++) {
        const f = this.Normer(x, fin); let choix = 0, mieux = -Infinity;
        for (let j = 0; j < SIGNES.length; j++) { let z = 0; for (let i = 0; i < d; i++) z += this.P[j * d + i] * f[i]; if (z > mieux) { mieux = z; choix = j; } }
        if (SIGNES[choix] === "§") return texte;
        texte += SIGNES[choix];
        if (morceau) { morceau(SIGNES[choix]); await pause(0, stop); }
        x = this.Avancer(choix, n, garde);
      }
      return null;
    }
  }

  // ---------- Cerveau (CrowAI.cs) ----------
  const Reflechis = X(String.raw`^\s*(réfléchis|reflechis|réfléchi|reflechi|raisonne)\s*(à|a|sur)?\s*[:,]?\s+(?<q>[^]+)$`, "i");
  const SaitPenser = X(String.raw`\d[^]*\d|\b(plus|moins)\s+\p{L}+\s+qu|\b(tous\s+les|toutes\s+les|chaque|aucune?|tout)\s[^]*\best\b`, "i");
  const Suite = R`^(?!.*\b0\d)\s*((continue|complète|suite|quel\s+(nombre|chiffre))\b[^\d]*)?-?\d+(\s*[,;]?\s+\d+){2,}\s*[,;]?\s*(\?|\.\.\.|…)*\s*$`;
  const PasCompris = "Je n'ai pas compris, ou je ne connais pas encore. Essaie avec d'autres mots, ou écris « cherche » puis un sujet : je regarderai sur Internet.";
  class Cerveau {
    constructor({ cerveau, pensee, anglais, stock }) {
      this.reseau = new Reseau(cerveau); this.pensee = pensee ? new Pensee(pensee) : null; this.anglais = new Anglais(anglais);
      this.memoire = new Memoire(stock); this.discussions = new Discussions(stock); this.prive = false; this.dernieres = new Map();
    }
    Varier(reponse) {
      const choix = reponse.split(" || ");
      if (choix.length === 1) return reponse;
      let i = Math.floor(Math.random() * choix.length);
      if (this.dernieres.get(reponse) === i) i = (i + 1) % choix.length;
      this.dernieres.set(reponse, i);
      return choix[i];
    }
    async Penser(question, morceau, stop) {
      morceau("Je réfléchis…\n");
      const pensee = await this.pensee.Repondre(question, morceau, stop);
      if (pensee === null) { morceau("\n\nJe n'y arrive pas : c'est trop long ou trop différent de mes exercices."); return; }
      const sur = Raisonner(question) ?? Suivre(question);
      morceau("\n\n" + (sur === null ? "(Trouvé par mon mini-cerveau : il peut se tromper.)" : Accord(pensee, sur) ? "(Vérifié : mes règles exactes donnent la même chose.)" : "Je me suis trompé. Mes règles exactes donnent :\n" + sur));
    }
    // Sur le téléphone, deux tournures de la version PC changent.
    Repondre(texte, toutes, actuelle, morceau, stop) { return this.Suivant(texte, toutes, actuelle, m => morceau(m.replaceAll("sur ton PC", "sur ton téléphone").replaceAll("supprimer à gauche", "supprimer dans le menu")), stop); }
    async Suivant(message, toutes, actuelle, morceau, stop) {
      const aide = Detresse(message);
      if (aide !== null) { this.prive = true; morceau(aide); return; } // ni Internet, ni partage
      let question = Comprendre(message);
      const ordre = trouve(Reflechis, question);
      if (ordre && !(this.pensee && est(SaitPenser, ordre.n.q))) question = ordre.n.q;
      else if (this.pensee && (ordre || est(Suite, question))) {
        let sujet = ordre ? ordre.n.q : question;
        if (est(Suite, sujet) && Suivre(sujet) === null) { morceau("Je ne reconnais pas la règle de cette suite. Je connais celles qui ajoutent, enlèvent ou multiplient toujours par le même nombre."); return; }
        if (est(Suite, sujet)) sujet = "continue la suite " + sujet.match(/-?\d+/g).join(", ");
        return this.Penser(sujet, morceau, stop);
      }
      const prive = this.discussions.Oublier(question) ?? this.memoire.Oublier(question) ?? this.discussions.Noter(question, true) ?? this.discussions.Rappeler(question, toutes, actuelle);
      if (prive !== null) this.prive = true;
      const direct = prive ?? this.anglais.Repondre(question, true) ?? Heure(question, new Date()) ?? Raisonner(question);
      if (direct !== null) { morceau(direct); return; }
      const parties = Internet.EstDemandee(question) ? [] : Separer(question);
      for (let i = 0; i < parties.length; i++) { morceau((i ? "\n\n" : "") + (i + 1) + ") " + parties[i] + "\n"); await this.Suivant(parties[i], toutes, actuelle, morceau, stop); }
      if (parties.length) return;
      const { mot, versFrancais } = Anglais.AChercher(question), sujetOk = mot !== null || Internet.EstUnSujet(question), souvenir = sujetOk ? this.memoire.Chercher(question) : null;
      if (!Internet.EstDemandee(question) && !est(Web.Meteo, question)) {
        const apprise = mot !== null ? this.reseau.inconnu : this.reseau.Repondre(question);
        if (apprise !== this.reseau.inconnu) { morceau(this.Varier(apprise)); return; }
        if (souvenir !== null) { morceau(souvenir); return; }
        let note = this.discussions.Noter(question, false);
        if (note !== null) this.prive = true; else note = this.anglais.Repondre(question, false);
        if (note !== null) { morceau(note); return; }
      }
      if (!sujetOk) { morceau(PasCompris); return; }
      let page;
      try { page = mot !== null ? await Internet.ChercherAnglais(mot, versFrancais, stop) : await Web.Repondre(question, stop); }
      catch (e) { if (stop?.aborted) throw e; morceau(souvenir ?? (e instanceof LimiteWeb ? e.message : Internet.Avertissement(e))); return; }
      morceau(page ?? (mot !== null ? "Je n'ai pas trouvé la traduction de « " + mot + " ». Vérifie l'orthographe ou essaie un mot plus simple." : Internet.EstDemandee(question) ? "Je n'ai rien trouvé d'assez proche sur Internet. Essaie avec d'autres mots." : PasCompris));
      if (page !== null && page[0] !== "⚠" && !est(Web.Passager, question) && !est(Web.Meteo, question)) this.memoire.Retenir(question, page);
    }
  }

  // ---------- Partage.cs : seulement après un oui ----------
  const Mail = S`[\w.+-]+@[\w-]+\.\w[\w.]*`, Telephone = S`(?<!\d)(?:\+\d{2,3}[ .-]?|0)[1-9](?:[ .-]?\d{2}){4}(?!\d)`;
  const Masquer = s => { s = change(Telephone, change(Mail, s.trim(), "[adresse e-mail]"), "[téléphone]"); return s.length > 2000 ? s.slice(0, 2000) + "…" : s; };

  return { MILLIERS: "\u202f", Cerveau, Reseau, Anglais, Discussions, Memoire, Pensee, Internet, Mots, Comprendre, Corriger, Detresse, Raisonner, Heure, Web, Suivre, Accord, Completer, Separer, Definitions, Masquer, Secret: s => est(Secret, s) };
})();
if (typeof module !== "undefined") module.exports = Crow;
