// Página do convidado: sorteio, câmera, prévia e envio.

const NIVEIS = { facil: "Fácil", intermediario: "Intermediário", criativo: "Criativo" };

const foto = (nivel, textos) => textos.map((texto) => ({ nivel, tipo: "foto", texto }));
const video = (nivel, textos) => textos.map((texto) => ({ nivel, tipo: "video", texto }));

const DESAFIOS = [
  ...foto("facil", [
    "Uma selfie com os noivos",
    "Flagre alguém dançando muito",
    "Alguém cantando no karaokê",
    "Foto no espelho das iniciais",
    "O abraço mais apertado da festa",
    "Foto das alianças",
    "Fotografe o detalhe mais bonito da decoração",
    "Registre um prato de comida que chamou sua atenção",
    "Fotografe o sapato mais elegante da festa",
    "Tire uma foto dos noivos sem que eles percebam",
    "Registre um detalhe da roupa de um padrinho ou madrinha",
    "Fotografe a decoração de um ângulo diferente",
  ]),
  ...foto("intermediario", [
    "Foto com o convidado mais velho da festa",
    "Um brinde com pelo menos 4 pessoas",
    "Três pessoas com nomes que começam com a mesma letra",
    "Alguém que veio de mais longe",
    "Pessoas de três gerações diferentes",
    "Cinco pessoas fazendo a mesma pose",
    "Alguém que você conheceu hoje",
    "Alguém que conhece o noivo ou a noiva há mais de 10 anos",
    "Alguém usando a mesma cor de roupa que você",
    "Um parente de um dos noivos",
  ]),
  ...foto("criativo", [
    "Todo mundo da sua mesa fazendo careta",
    "Foto de um casal imitando os noivos",
    "Sua melhor pose de padrinho ou madrinha",
    "Recrie uma capa de revista com seus amigos",
    "Faça uma pose de novela mexicana",
    "Finja que está em um casamento de celebridades",
    "Recrie uma cena romântica de filme",
    "Todos apontando para os noivos",
    "Todos pulando",
    "De costas, olhando por cima do ombro",
    "Uma pose de banda musical com sua mesa",
  ]),
  ...video("criativo", [
    "Alguém dando um conselho engraçado aos noivos",
    "Um grupo fazendo uma declaração de amor aos noivos",
    "Alguém tentando cantar uma música romântica",
    "Uma coreografia improvisada",
    "Alguém definindo o casamento em uma palavra",
    "Um brinde coletivo",
    "5 segundos mostrando a energia da festa",
  ]),
];

let desafioAtual = null;
let midia = null; // { id, arquivo, miniatura, formato, extensao, url, tipo } do que está na prévia

const VIDEO_SEGUNDOS = 10;
const VIDEO_MB = 25;
const EXTENSOES = {
  "image/jpeg": "jpg",
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "video/webm": "webm",
  "video/3gpp": "3gp",
};
const FOTO = { lado: 1600, qualidade: 0.82 }; // lado maior, em pixels
const MINIATURA = { lado: 480, qualidade: 0.7 };

// ---------- Sorteio sem repetição neste celular ----------
const CHAVE = "desafios-sorteados";
let sorteados = [];
try {
  const salvos = JSON.parse(localStorage.getItem(CHAVE));
  if (Array.isArray(salvos)) sorteados = salvos;
} catch { /* sem armazenamento: vale só para esta visita */ }

function sortear() {
  let opcoes = DESAFIOS.filter((d) => !sorteados.includes(d.texto));

  // A lista acabou: recomeça, sem repetir o que está na tela.
  if (opcoes.length === 0) {
    sorteados = [];
    opcoes = DESAFIOS.filter((d) => d !== desafioAtual);
  }

  desafioAtual = opcoes[Math.floor(Math.random() * opcoes.length)];
  sorteados.push(desafioAtual.texto);
  try { localStorage.setItem(CHAVE, JSON.stringify(sorteados)); } catch { /* idem */ }
  descartarMidia();
  mostrarDesafio();
}

function mostrarDesafio() {
  const ehVideo = desafioAtual.tipo === "video";
  $("texto-desafio").textContent = desafioAtual.texto;
  $("grau").textContent = NIVEIS[desafioAtual.nivel];

  const cartao = $("cartao");
  cartao.classList.remove("entrando");
  void cartao.offsetWidth; // reinicia a animação
  cartao.classList.add("entrando");

  $("capturar").textContent = ehVideo ? `Gravar vídeo de até ${VIDEO_SEGUNDOS} s` : "Tirar foto";
  $("da-galeria").textContent = ehVideo ? "Já tenho o vídeo" : "Já tenho a foto";
  $("aviso").textContent = "";
}

// ---------- Telas (o botão voltar do celular também funciona) ----------
const FOCO = { inicio: "nomes", desafio: "saudacao", previa: "titulo-previa", obrigado: "titulo-obrigado" };

function mostrarTela(nome) {
  for (const tela of Object.keys(FOCO)) $(`tela-${tela}`).hidden = tela !== nome;
  const dourada = nome === "desafio" || nome === "previa";
  document.body.classList.toggle("no-desafio", dourada);
  document.querySelector('meta[name="theme-color"]').content = dourada ? "#c9a24a" : "#faf6ec";
  if (nome !== "previa") $("palco").querySelector("video")?.pause();
  window.scrollTo(0, 0);
  $(FOCO[nome]).focus({ preventScroll: true });
}

function telaDoEndereco() {
  if (location.hash === "#previa" && midia) return mostrarTela("previa");
  if (location.hash && desafioAtual) {
    history.replaceState(null, "", "#desafio");
    return mostrarTela("desafio");
  }
  mostrarTela("inicio");
}
window.addEventListener("popstate", telaDoEndereco);

function saudar() {
  const nome = $("nome").value.trim();
  $("saudacao").textContent = nome ? `${nome}, seu desafio é` : "Seu desafio é";
}

$("form-inicio").addEventListener("submit", (evento) => {
  evento.preventDefault();
  saudar();
  sortear();
  history.pushState(null, "", "#desafio");
  mostrarTela("desafio");
});

$("sortear-outro").addEventListener("click", sortear);
$("voltar").addEventListener("click", () => history.back());
$("voltar-previa").addEventListener("click", () => history.back());

// ---------- Câmera e galeria do celular ----------
let ultimaEntrada = null;

function abrirEntrada(id) {
  // Alguns celulares recarregam a página ao abrir a câmera: guarda o desafio para não perdê-lo.
  try {
    sessionStorage.setItem("desafio-atual", JSON.stringify({ texto: desafioAtual.texto, nome: $("nome").value }));
  } catch { /* segue sem guardar */ }

  ultimaEntrada = id;
  const entrada = $(id);
  entrada.accept = desafioAtual.tipo === "video" ? "video/*" : "image/*";
  entrada.value = ""; // permite escolher o mesmo arquivo de novo
  entrada.click();
}

$("capturar").addEventListener("click", () => abrirEntrada("entrada-camera"));
$("da-galeria").addEventListener("click", () => abrirEntrada("entrada-galeria"));
$("trocar").addEventListener("click", () => abrirEntrada(ultimaEntrada));
for (const id of ["entrada-camera", "entrada-galeria"]) {
  $(id).addEventListener("change", (evento) => {
    const arquivo = evento.target.files[0];
    if (arquivo) receberArquivo(arquivo);
  });
}

// ---------- Prévia ----------
function descartarMidia() {
  if (midia) URL.revokeObjectURL(midia.url);
  midia = null;
  $("palco").replaceChildren();
}

// Abre o arquivo num <img> ou <video>; rejeita se o celular não conseguir ler.
function carregar(url, tipo) {
  return new Promise((resolver, rejeitar) => {
    const elemento = document.createElement(tipo === "video" ? "video" : "img");
    elemento.onerror = () => rejeitar(new Error("ilegível"));
    if (tipo === "video") {
      elemento.controls = true;
      elemento.playsInline = true;
      elemento.preload = "auto"; // o arquivo já está no celular
      elemento.setAttribute("aria-label", "Prévia do vídeo");
      elemento.onloadedmetadata = () => resolver(elemento);
      elemento.src = `${url}#t=0.001`; // faz o iPhone mostrar o primeiro quadro
    } else {
      elemento.alt = "Prévia da foto";
      elemento.onload = () => resolver(elemento);
      elemento.src = url;
    }
  });
}

// Redesenha em um tamanho menor. Também remove os dados escondidos da foto, como a localização.
function reduzir(origem, largura, altura, { lado, qualidade }) {
  const escala = Math.min(1, lado / Math.max(largura, altura));
  const tela = document.createElement("canvas");
  tela.width = Math.max(1, Math.round(largura * escala));
  tela.height = Math.max(1, Math.round(altura * escala));
  const pincel = tela.getContext("2d");
  pincel.fillStyle = "#fff"; // JPEG não tem transparência
  pincel.fillRect(0, 0, tela.width, tela.height);
  pincel.imageSmoothingQuality = "high";
  pincel.drawImage(origem, 0, 0, tela.width, tela.height);
  return new Promise((resolver, rejeitar) => {
    tela.toBlob((jpeg) => (jpeg ? resolver({ tela, jpeg }) : rejeitar(new Error("sem JPEG"))), "image/jpeg", qualidade);
  });
}

async function prepararFoto(imagem) {
  const foto = await reduzir(imagem, imagem.naturalWidth, imagem.naturalHeight, FOTO);
  const mini = await reduzir(foto.tela, foto.tela.width, foto.tela.height, MINIATURA);
  return { arquivo: foto.jpeg, miniatura: mini.jpeg };
}

// O vídeo segue como foi gravado; a miniatura é o primeiro quadro.
// Se o celular não liberar o quadro, fica null e a galeria mostra um ícone no lugar.
async function miniaturaDoVideo(video) {
  if (video.readyState < 2) {
    await new Promise((resolver) => {
      video.addEventListener("loadeddata", resolver, { once: true });
      setTimeout(resolver, 3000);
    });
  }
  if (video.readyState < 2 || !video.videoWidth) return null;
  try {
    return (await reduzir(video, video.videoWidth, video.videoHeight, MINIATURA)).jpeg;
  } catch {
    return null;
  }
}

// Alguns celulares não informam o formato do vídeo; nesse caso, vale o final do nome.
function formatoDoVideo(arquivo) {
  const informado = arquivo.type.split(";")[0].toLowerCase();
  if (EXTENSOES[informado]) return informado;
  const final = arquivo.name.split(".").pop().toLowerCase().replace("m4v", "mp4");
  return Object.keys(EXTENSOES).find((f) => f.startsWith("video/") && EXTENSOES[f] === final);
}

async function receberArquivo(arquivo) {
  const { tipo } = desafioAtual;
  const ehVideo = tipo === "video";
  const naPrevia = !$("tela-previa").hidden;
  const aviso = $(naPrevia ? "aviso-previa" : "aviso");
  const botoes = document.querySelectorAll("#tela-desafio button, #tela-previa button");

  if (ehVideo && arquivo.size > VIDEO_MB * 1024 * 1024) {
    aviso.textContent = `Esse vídeo passa de ${VIDEO_MB} MB. Grave um mais curto.`;
    return;
  }

  const formato = ehVideo ? formatoDoVideo(arquivo) : "image/jpeg";
  if (!formato) {
    aviso.textContent = "Esse formato de vídeo não é aceito. Grave pela câmera do celular.";
    return;
  }

  aviso.textContent = ehVideo ? "Preparando o vídeo…" : "Preparando a foto…";
  botoes.forEach((b) => { b.disabled = true; });
  let url = URL.createObjectURL(arquivo);
  try {
    let elemento = await carregar(url, tipo);
    // Meio segundo de folga: a câmera raramente para no segundo exato.
    if (ehVideo && Number.isFinite(elemento.duration) && elemento.duration > VIDEO_SEGUNDOS + 0.5) {
      URL.revokeObjectURL(url);
      aviso.textContent = `Esse vídeo tem ${Math.ceil(elemento.duration)} segundos. O limite é ${VIDEO_SEGUNDOS}.`;
      return;
    }

    let pronto;
    if (ehVideo) {
      pronto = { arquivo, miniatura: await miniaturaDoVideo(elemento) };
    } else {
      // A prévia mostra a foto já reduzida, igual à que será enviada.
      pronto = await prepararFoto(elemento);
      URL.revokeObjectURL(url);
      url = URL.createObjectURL(pronto.arquivo);
      elemento = await carregar(url, tipo);
    }

    descartarMidia();
    midia = { ...pronto, id: crypto.randomUUID(), formato, extensao: EXTENSOES[formato], url, tipo };
    $("enviar").textContent = "Enviar";
    $("palco").append(elemento);
    $("titulo-previa").textContent = desafioAtual.texto;
    $("aviso").textContent = "";
    $("aviso-previa").textContent = "";
    if (!naPrevia) {
      history.pushState(null, "", "#previa");
      mostrarTela("previa");
    }
  } catch {
    URL.revokeObjectURL(url);
    aviso.textContent = `Não deu para abrir ${ehVideo ? "esse vídeo" : "essa foto"}. Tente outra vez.`;
  } finally {
    botoes.forEach((b) => { b.disabled = false; });
  }
}

// ---------- Envio ----------
// XMLHttpRequest em vez de fetch porque informa o progresso.
function postar(caminho, corpo, formato, aoProgredir) {
  return new Promise((resolver, rejeitar) => {
    const pedido = new XMLHttpRequest();
    pedido.open("POST", SUPABASE_URL + caminho);
    pedido.timeout = 5 * 60 * 1000;
    pedido.setRequestHeader("apikey", SUPABASE_CHAVE);
    pedido.setRequestHeader("Content-Type", formato);
    if (aoProgredir) pedido.upload.onprogress = (e) => { if (e.lengthComputable) aoProgredir(e.loaded / e.total); };
    pedido.onload = () => {
      // "Já existe" quer dizer que uma tentativa anterior chegou, mas a resposta se perdeu.
      const jaExiste = pedido.status === 409 || /"statusCode":\s*"409"/.test(pedido.responseText);
      if (jaExiste || (pedido.status >= 200 && pedido.status < 300)) resolver();
      else rejeitar(new Error(`${pedido.status} ${pedido.responseText}`));
    };
    pedido.onerror = pedido.ontimeout = () => rejeitar(new Error("sem conexão"));
    pedido.send(corpo);
  });
}

async function enviar(envio, aoProgredir) {
  const caminhoFoto = `${envio.id}/arquivo.${envio.extensao}`;
  const caminhoMiniatura = envio.miniatura ? `${envio.id}/mini.jpg` : null;

  await postar(`/storage/v1/object/fotos/${caminhoFoto}`, envio.arquivo, envio.formato, aoProgredir);
  if (caminhoMiniatura) {
    await postar(`/storage/v1/object/fotos/${caminhoMiniatura}`, envio.miniatura, "image/jpeg");
  }
  // Por último, para a galeria nunca mostrar um envio pela metade.
  await postar("/rest/v1/envios", JSON.stringify({
    id: envio.id,
    nome: envio.nome,
    desafio: envio.desafio,
    nivel: envio.nivel,
    tipo: envio.tipo,
    caminho_foto: caminhoFoto,
    caminho_miniatura: caminhoMiniatura,
    publica: envio.publica,
  }), "application/json");
}

const avisarAoSair = (evento) => evento.preventDefault();

$("form-previa").addEventListener("submit", async (evento) => {
  evento.preventDefault();
  if (!midia) return;

  const ehVideo = midia.tipo === "video";
  const nome = $("nome").value.trim();
  const publica = new FormData(evento.target).get("publica") === "sim";
  const aviso = $("aviso-previa");
  const controles = document.querySelectorAll("#tela-desafio button, #tela-previa button, #tela-previa input");

  controles.forEach((c) => { c.disabled = true; });
  window.addEventListener("beforeunload", avisarAoSair);
  aviso.textContent = "Enviando…";
  try {
    await enviar(
      { ...midia, nome: nome || null, publica, desafio: desafioAtual.texto, nivel: desafioAtual.nivel },
      (parte) => { aviso.textContent = `Enviando… ${Math.round(parte * 100)}%`; },
    );
    $("titulo-obrigado").textContent = nome ? `Obrigado, ${nome}!` : "Obrigado!";
    const oQue = ehVideo ? "Seu vídeo chegou" : "Sua foto chegou";
    $("texto-obrigado").textContent = publica
      ? `${oQue}. A galeria abre quando os noivos liberarem.`
      : `${oQue}. Só os noivos vão ver.`;
    aviso.textContent = "";
    descartarMidia();
    try { sessionStorage.removeItem("desafio-atual"); } catch { /* sem armazenamento */ }
    history.replaceState(null, "", "#obrigado");
    mostrarTela("obrigado");
  } catch (erro) {
    console.warn("Falha no envio:", erro.message);
    aviso.textContent = `Não deu para enviar. ${ehVideo ? "Seu vídeo" : "Sua foto"} continua aqui.`;
    $("enviar").textContent = "Tentar de novo";
  } finally {
    window.removeEventListener("beforeunload", avisarAoSair);
    controles.forEach((c) => { c.disabled = false; });
  }
});

$("outro-desafio").addEventListener("click", () => {
  sortear();
  history.replaceState(null, "", "#desafio");
  mostrarTela("desafio");
});

// ---------- Início ----------
$("nomes").textContent = NOIVOS.join(" e ");
$("iniciais").textContent = NOIVOS.map((n) => n.trim()[0]).join("&");
document.title = `Desafio das fotos: ${NOIVOS.join(" e ")}`;

if (location.hash) {
  try {
    const salvo = JSON.parse(sessionStorage.getItem("desafio-atual"));
    desafioAtual = DESAFIOS.find((d) => d.texto === salvo?.texto) ?? null;
    if (desafioAtual) {
      $("nome").value = salvo.nome;
      saudar();
      mostrarDesafio();
    }
  } catch { /* sem desafio guardado: começa do início */ }
  if (!desafioAtual) history.replaceState(null, "", location.pathname + location.search);
  telaDoEndereco();
}
