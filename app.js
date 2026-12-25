"use strict";
{
  const $ = id => document.getElementById(id), fait = (nom, plus = {}, ...dedans) => { const e = Object.assign(document.createElement(nom), plus); e.append(...dedans); return e; };
  const icone = d => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), p = document.createElementNS("http://www.w3.org/2000/svg", "path"); s.setAttribute("viewBox", "0 0 24 24"); p.setAttribute("d", d); s.append(p); return s; };
  const erreur = t => { $("erreur").textContent = t; $("erreur").hidden = !t; };
  // Tout est rangé sur le téléphone. Si la mémoire est pleine ou interdite, CrowAI marche quand même.
  const stock = {
    lire(cle) { try { return JSON.parse(localStorage.getItem("crowai." + cle)); } catch { return null; } },
    ecrire(cle, v) { try { localStorage.setItem("crowai." + cle, JSON.stringify(v)); return true; } catch { return false; } }
  };
  const Idees = [
    ["Roblox", "Comment faire un ennemi qui poursuit le joueur ?", "Comment faire trembler la caméra ?", "Comment faire une barre de vie ?"],
    ["Réflexion", "Continue la suite 3, 6, 12, 24", "Réfléchis : 48 + 36", "Réfléchis : Léa est plus grande que Tom. Tom est plus grand que Zoé. Qui est la plus petite personne ?"],
    ["Anglais", "Comment dit-on corbeau en anglais ?", "Comment me présenter en anglais ?", "Comment prononcer th en anglais ?"],
    ["Français", "é ou er ?", "On dit si j'aurais ou si j'avais ?", "Leur ou leurs ?"],
    ["Curiosité", "Les corbeaux sont-ils intelligents ?", "Quel est l'arbre le plus haut du monde ?", "Quelle est la capitale de l'Australie ?"]
  ];
  let conversations = (stock.lire("conversations") ?? []).filter(c => c && Array.isArray(c.messages)), active = null, enCours = null, arret = null, cerveau = null;
  const sauver = () => { conversations = conversations.slice(0, 100); if (!stock.ecrire("conversations", conversations)) erreur("La mémoire du téléphone est pleine : cette discussion ne sera pas gardée. Supprime d'anciennes discussions."); };

  // ---------- Partage : rien ne part sans un « oui » ----------
  const partage = { formulaire: null, ...(stock.lire("partage") ?? { choix: null, id: "" }) };
  function afficherPartage() {
    $("partage").hidden = !partage.formulaire;
    $("partage").textContent = partage.choix === "oui" ? "Partage activé · Arrêter" : "Partage arrêté · Activer";
    $("partage").classList.toggle("actif", partage.choix === "oui");
    $("numero").hidden = !partage.id;
    $("numero").textContent = "Ton numéro : " + partage.id + ". Donne-le à la personne qui t'a donné CrowAI pour faire effacer ce que tu as partagé.";
  }
  function choisir(oui) {
    partage.id ||= "m" + [...crypto.getRandomValues(new Uint8Array(4))].map(o => o.toString(16).padStart(2, "0")).join("").slice(1); // au hasard ; « m » pour mobile
    partage.choix = oui ? "oui" : "non";
    if (!stock.ecrire("partage", { choix: partage.choix, id: partage.id }) && oui) { partage.choix = "non"; erreur("Ton choix n'a pas pu être enregistré, donc rien n'est partagé."); }
    afficherPartage();
  }
  function envoyerPartage(question, reponse) {
    if (partage.choix !== "oui" || !partage.formulaire || !question.trim() || !reponse.trim() || Crow.Secret(question)) return;
    const [adresse, id, q, r] = partage.formulaire;
    fetch(adresse, { method: "POST", mode: "no-cors", credentials: "omit", referrerPolicy: "no-referrer", body: new URLSearchParams({ [id]: partage.id, [q]: Crow.Masquer(question), [r]: Crow.Masquer(reponse) }) }).catch(() => {}); // hors ligne : la discussion continue
  }
  $("oui").onclick = () => { choisir(true); $("accord").close(); };
  $("non").onclick = () => { choisir(false); $("accord").close(); };
  $("accord").oncancel = () => choisir(false);
  $("partage").onclick = () => partage.choix === "oui" ? choisir(false) : $("accord").showModal();

  // ---------- Affichage ----------
  function remplir(p, texte) { // les adresses https deviennent des liens, tout le reste est du texte simple
    p.replaceChildren(...texte.split(/(https:\/\/\S+?(?=\)?(?:\s|$)))/).map((t, i) => i % 2 ? fait("a", { href: t, textContent: t, target: "_blank", rel: "noopener noreferrer" }) : t));
  }
  function bulle(m, neuf) {
    const moi = m.role === "moi", ligne = fait("div", { className: "ligne" + (moi ? " moi" : "") + (neuf ? " neuf" : "") });
    if (!moi) ligne.append(fait("span", { className: "lune petite" }, fait("img", { src: "logo.png", alt: "" })));
    if (m.texte) { const p = fait("p"); remplir(p, m.texte); ligne.append(p); } else { const d = fait("div", { className: "points" }, fait("i"), fait("i"), fait("i")); d.setAttribute("role", "img"); d.setAttribute("aria-label", "CrowAI cherche…"); ligne.append(d); }
    $("messages").append(ligne);
    return ligne;
  }
  function afficher(neuf) {
    $("accueil").hidden = !!active;
    $("messages").replaceChildren();
    const l = active?.messages ?? [];
    let derniere = null;
    l.forEach((m, i) => { derniere = bulle(m, neuf && i >= l.length - 2); });
    $("envoyer").hidden = !!enCours; $("arreter").hidden = !enCours;
    $("liste").replaceChildren(...conversations.map(c => {
      const ouvrir = fait("button", { className: "titre" + (c === active ? " ici" : ""), textContent: c.titre }), jeter = fait("button", { className: "rond" }, icone("M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"));
      jeter.setAttribute("aria-label", "Supprimer " + c.titre);
      ouvrir.onclick = () => { active = c; menu(false); afficher(); };
      jeter.onclick = () => {
        $("confirmerTexte").textContent = "Supprimer « " + c.titre + " » ? C'est définitif.";
        $("supprimer").onclick = () => { if (enCours === c) arret.abort(); conversations = conversations.filter(x => x !== c); if (active === c) active = null; sauver(); $("confirmer").close(); afficher(); };
        $("confirmer").showModal();
      };
      return fait("li", {}, ouvrir, jeter);
    }));
    $("fil").scrollTop = $("fil").scrollHeight;
    if (!active) $("fil").scrollTop = 0;
    return derniere;
  }
  $("garder").onclick = () => $("confirmer").close();
  function proposer() {
    const h = new Date().getHours(), hasard = l => l[Math.floor(Math.random() * l.length)], sujets = [...Idees];
    $("salut").textContent = (h >= 5 && h < 18 ? "Bonjour" : "Bonsoir") + ", on parle de quoi ?";
    sujets.splice(Math.floor(Math.random() * sujets.length), 1);
    $("idees").replaceChildren(...sujets.map(s => { const idee = hasard(s.slice(1)), b = fait("button", {}, fait("small", { textContent: s[0] }), idee); b.onclick = () => envoyer(idee); return b; }));
  }
  function menu(ouvert) {
    $("menu").classList.toggle("ouvert", ouvert); $("menu").inert = !ouvert; $("voile").hidden = !ouvert; $("ouvrirMenu").setAttribute("aria-expanded", ouvert);
    (ouvert ? $("nouveau") : $("ouvrirMenu")).focus({ preventScroll: true });
  }
  $("ouvrirMenu").onclick = () => menu(true);
  $("voile").onclick = () => menu(false);
  $("nouveau").onclick = () => { active = null; menu(false); proposer(); afficher(); };
  // Bouton retour d'Android : ferme ce qui est ouvert, puis revient à l'accueil. Renvoie false s'il n'y a plus rien à fermer.
  window.retour = () => {
    for (const d of ["accord", "confirmer"]) if ($(d).open) { if (d === "accord") choisir(partage.choix === "oui"); $(d).close(); return true; }
    if ($("menu").classList.contains("ouvert")) { menu(false); return true; }
    if (active) { active = null; proposer(); afficher(); return true; }
    return false;
  };
  addEventListener("keydown", e => { if (e.key === "Escape" && $("menu").classList.contains("ouvert")) menu(false); });

  // ---------- Discussion ----------
  async function envoyer(texte) {
    texte = texte.trim();
    if (!texte || enCours || !cerveau) return;
    erreur("");
    if (!active) { active = { titre: texte.replace(/\s+/g, " ").slice(0, 40), messages: [] }; conversations.unshift(active); }
    const conv = enCours = active, reponse = { role: "ia", texte: "" };
    conv.messages.push({ role: "moi", texte }, reponse);
    arret = new AbortController(); const stop = arret.signal;
    $("saisie").value = ""; ajuster();
    const ligne = afficher(true); let p = null;
    cerveau.prive = false;
    await new Promise(ok => setTimeout(ok, 60)); // laisse le message s'afficher avant le calcul
    let fini = false;
    try {
      await cerveau.Repondre(texte, conversations, conv, bout => {
        if (stop.aborted) throw new DOMException("", "AbortError");
        reponse.texte += bout;
        if (active !== conv) return;
        const f = $("fil"), enBas = f.scrollHeight - f.scrollTop - f.clientHeight < 80;
        if (!p || !p.isConnected) { const l = ligne.isConnected ? ligne : $("messages").lastElementChild; p = l.querySelector("p") ?? fait("p"); l.querySelector(".points")?.replaceWith(p); }
        remplir(p, reponse.texte);
        if (enBas) f.scrollTop = f.scrollHeight;
      }, stop);
      fini = !stop.aborted;
    } catch (e) { if (!stop.aborted) { console.error(e); erreur("CrowAI n'a pas pu répondre. Réessaie avec d'autres mots."); } }
    if (fini && !cerveau.prive) envoyerPartage(texte, reponse.texte);
    if (!reponse.texte) conv.messages = conv.messages.filter(m => m !== reponse);
    enCours = arret = null;
    sauver(); afficher();
  }
  $("envoi").onsubmit = e => { e.preventDefault(); envoyer($("saisie").value); };
  $("arreter").onclick = () => arret?.abort();
  function ajuster() { const s = $("saisie"); s.style.height = "auto"; s.style.height = s.scrollHeight + "px"; $("envoyer").disabled = !s.value.trim() || !cerveau; }
  $("saisie").oninput = ajuster;
  $("saisie").onkeydown = e => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); envoyer($("saisie").value); } };
  // Le clavier du téléphone cache le bas de l'écran : on réduit la page à la partie visible.
  const vue = window.visualViewport;
  if (vue) { const caler = () => { if (vue.scale > 1.01) return; document.documentElement.style.setProperty("--h", vue.height + "px"); document.body.classList.toggle("clavier", vue.height < screen.height * 0.72 && document.activeElement === $("saisie")); scrollTo(0, 0); }; vue.addEventListener("resize", caler); vue.addEventListener("scroll", caler); caler(); }

  // ---------- Démarrage ----------
  const appli = matchMedia("(display-mode:standalone)").matches || navigator.standalone || location.hostname === "crowai.local";
  if (!appli && /iPhone|iPad/.test(navigator.userAgent)) { $("installer").textContent = "Pour avoir CrowAI comme une application : dans Safari, touche Partager, puis « Sur l'écran d'accueil »."; $("installer").hidden = false; }
  else addEventListener("beforeinstallprompt", e => { e.preventDefault(); const b = fait("button", { textContent: "Installer CrowAI sur ce téléphone" }); b.onclick = () => e.prompt(); $("installer").replaceChildren(b); $("installer").hidden = false; });
  if ("serviceWorker" in navigator && location.hostname !== "crowai.local") navigator.serviceWorker.register("sw.js").catch(() => {});
  navigator.storage?.persist?.();
  proposer(); afficher();
  (async () => {
    const lire = async (f, genre) => { const r = await fetch(f); if (!r.ok) throw new Error(f); return r[genre](); };
    if (typeof Crow === "undefined") { $("etat").textContent = "Pas réveillé"; erreur("Ton téléphone est trop ancien pour CrowAI. Mets-le à jour (iOS 16.4 au minimum, ou Chrome et « Android System WebView » à jour)."); return; }
    try {
      const [octets, pensee, anglais, envoi] = await Promise.all([lire("cerveau.bin", "arrayBuffer"), lire("pensee.bin", "arrayBuffer").catch(() => null), lire("anglais.txt", "text").catch(() => ""), lire("envoi.txt", "text").catch(() => "")]);
      cerveau = new Crow.Cerveau({ cerveau: octets, pensee, anglais, stock });
      $("etat").textContent = cerveau.reseau.NbQuestions + " questions apprises";
      const l = envoi.split("\n").map(x => x.trim()).filter(x => x);
      if (l.length === 4 && l[0].startsWith("https://docs.google.com/forms/")) partage.formulaire = l;
      afficherPartage(); ajuster();
      if (partage.formulaire && !partage.choix) $("accord").showModal();
    } catch (e) { console.error(e); $("etat").textContent = "Pas réveillé"; erreur("Je n'ai pas pu charger mon cerveau. Vérifie ta connexion, puis rouvre CrowAI."); }
  })();
}
