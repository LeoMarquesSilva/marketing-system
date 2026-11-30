-- Acordos trabalhistas em esteira: o processo entra em acordos quando a advogada escolhe (pela Carteira ou pela
-- ficha) e pode sair. Só acrescenta: nada que já está gravado muda, e quem já tem negociação começada fica em acordos.

alter table public.proc_negociacoes
  add column if not exists em_acordos boolean not null default false,
  add column if not exists incluido_em timestamptz,
  add column if not exists incluido_por_nome text;

comment on column public.proc_negociacoes.em_acordos is
  'O processo está na esteira de acordos (escolhido pela advogada na Carteira Trabalhista ou na ficha).';

-- As negociações que já existem (e-mail enviado, valor máximo importado…) entram na esteira.
update public.proc_negociacoes
   set em_acordos = true,
       incluido_em = coalesce(incluido_em, created_at)
 where em_acordos = false;

create index if not exists proc_negociacoes_em_acordos_idx on public.proc_negociacoes (em_acordos) where em_acordos;

-- O histórico registra quando o processo entrou e saiu de acordos.
alter table public.proc_negociacao_eventos drop constraint if exists proc_negociacao_eventos_tipo_check;
alter table public.proc_negociacao_eventos add constraint proc_negociacao_eventos_tipo_check check (
  tipo in ('email_enviado', 'email_recebido', 'email_rascunho', 'status', 'proposta', 'contraproposta', 'acordo', 'valor_maximo', 'observacao', 'importacao', 'inclusao', 'retirada')
);
