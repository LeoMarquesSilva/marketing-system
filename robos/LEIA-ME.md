# Os robôs saíram daqui

Desde 04/12/2026 o código dos robôs do Easypanel fica no repositório **RPAS-BP** (GitHub `ViniciusSchmockel/RPAS-BP`,
privado), junto com o robô do VIOS (antigo sama-rpa):

| Antes (aqui)   | Agora (RPAS-BP)   | Serviços do Easypanel |
|----------------|-------------------|-----------------------|
| `robos/autos`  | `autos/`          | robo-pauta, robo-autos-eproc-tjsp, robo-mala-direta, robo-autos-esaj, robo-autos-tjrj |
| `robos/warp`   | `servicos/warp/`  | warp |

Cada serviço tem o próprio Dockerfile em `servicos/<serviço>/Dockerfile` do RPAS-BP. O README da raiz de lá tem o mapa
completo. O histórico dos commits de `robos/` foi levado junto (`git log -- autos` no RPAS-BP).

Mudança em robô vai para o RPAS-BP, não para este repositório. O Orquestra continua com o lado do site: as rotas
`/api/robos/*`, `src/lib/processos/robo-server.ts`, `src/lib/robos/` etc.
