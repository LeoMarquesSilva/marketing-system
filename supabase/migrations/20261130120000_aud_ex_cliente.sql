-- Pauta de Audiências: processo Ex-Cliente (30/11/2026).
-- A pasta do processo está encerrada como "Encerrado - Ex-Cliente" no VIOS (em geral por substabelecimento), mas a
-- audiência continua na Minha Pauta do PJe. Ela fica na pauta com o selo Ex-Cliente, fora da distribuição, do WhatsApp
-- e do Outlook. A leitura do PJe, do Jus.br e da conferência com o VIOS marca a coluna pela pasta do SIOE.
alter table public.aud_audiencias add column if not exists ex_cliente boolean not null default false;
