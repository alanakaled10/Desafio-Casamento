// Galeria dos convidados: só as fotos públicas, e só depois que os noivos liberarem.
// Quem garante isso são as regras do Supabase, não esta página.

document.title = `Galeria: ${NOIVOS.join(" e ")}`;
$("nomes").textContent = NOIVOS.join(" e ");

// ---------- Busca por nome ----------
const ESPERA = 300; // milissegundos sem digitar antes de buscar
let pessoas = new Map(); // "ana" -> Set("Ana", "ana "): as formas como o nome foi escrito

// Ignora acentos, maiúsculas e espaços sobrando.
const simplificar = (nome) => nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

async function carregarPessoas() {
  const POR_PEDIDO = 1000;
  const novas = new Map();
  for (let inicio = 0; ; inicio += POR_PEDIDO) {
    const { dados } = await api(
      `/rest/v1/envios?select=nome&nome=not.is.null&order=criado_em.desc,id&limit=${POR_PEDIDO}&offset=${inicio}`,
    );
    for (const { nome } of dados) {
      const chave = simplificar(nome);
      if (chave) novas.set(chave, (novas.get(chave) ?? new Set()).add(nome));
    }
    if (dados.length < POR_PEDIDO) break;
  }
  pessoas = novas;
  $("filtro").hidden = pessoas.size === 0;
}

// Procura no começo de cada palavra: "ana" acha "Ana Lima" e "Maria Ana", mas não "Mariana".
function acharGrafias(termo) {
  return [...pessoas]
    .filter(([chave]) => ` ${chave}`.includes(` ${termo}`))
    .flatMap(([, grafias]) => [...grafias]);
}

let buscaAtual = "";
let relogio = null;

async function buscar() {
  const termo = simplificar($("busca").value);
  if (termo === buscaAtual) return;
  buscaAtual = termo;
  $("aviso").textContent = termo ? "Procurando…" : "Carregando…";
  try {
    let grafias = acharGrafias(termo);
    if (termo && grafias.length === 0) {
      await carregarPessoas(); // alguém pode ter enviado depois que a página abriu
      if (termo !== buscaAtual) return;
      grafias = acharGrafias(termo);
    }
    if (termo && grafias.length === 0) {
      envios = [];
      haMais = false;
      $("grade").replaceChildren();
      $("mais").hidden = true;
      $("aviso").textContent = "Nenhum envio com esse nome.";
      return;
    }
    const lista = grafias.map((g) => `"${g.replace(/["\\]/g, "\\$&")}"`).join(",");
    filtro = termo ? `&nome=in.${encodeURIComponent(`(${lista})`)}` : "";
    const total = await recomecar();
    if (termo !== buscaAtual) return;
    $("aviso").textContent = termo ? `${total} ${total === 1 ? "envio encontrado" : "envios encontrados"}` : "";
  } catch {
    if (termo !== buscaAtual) return;
    buscaAtual = null; // deixa repetir a mesma busca
    $("aviso").textContent = "Não deu para buscar. Confira a internet e tente de novo.";
  }
}

$("busca").addEventListener("input", () => {
  clearTimeout(relogio);
  relogio = setTimeout(buscar, ESPERA);
});
$("filtro").addEventListener("submit", (evento) => {
  evento.preventDefault();
  clearTimeout(relogio);
  buscar();
  $("busca").blur(); // fecha o teclado do celular
});

// ---------- Baixar ----------
aoAbrirNoVisor = (envio) => {
  $("texto-baixar").textContent = envio.tipo === "video" ? "Baixar vídeo" : "Baixar foto";
};

$("baixar").addEventListener("click", async () => {
  const envio = envios[indiceAberto];
  // A pessoa pode passar para outra foto enquanto esta baixa.
  const avisar = (texto) => { if (visor.open && envios[indiceAberto] === envio) $("visor-aviso").textContent = texto; };
  $("baixar").disabled = true;
  avisar("Baixando…");
  try {
    salvar(await buscarArquivo(envio), nomeDoArquivo(envio));
    avisar("");
  } catch {
    avisar("Não deu para baixar. Tente de novo.");
  }
  $("baixar").disabled = false;
});

// ---------- Início ----------
async function iniciar() {
  $("recarregar").hidden = true;
  $("recado").textContent = "Abrindo a galeria…";
  try {
    if (!(await galeriaLiberada())) {
      $("recado").textContent = "A galeria ainda está fechada. Volte quando os noivos liberarem as fotos.";
      return;
    }
    const [total] = await Promise.all([recomecar(), carregarPessoas()]);
    $("recado").textContent = total ? "As fotos da nossa festa, feitas por vocês." : "Ainda não há fotos por aqui.";
  } catch {
    $("recado").textContent = "Não deu para abrir a galeria. Confira a internet.";
    $("recarregar").hidden = false;
  }
}

$("recarregar").addEventListener("click", iniciar);
iniciar();
