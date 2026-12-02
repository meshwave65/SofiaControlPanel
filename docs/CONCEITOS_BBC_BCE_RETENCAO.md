# BBC e BCE — definições e implicações arquiteturais (conceitual)

**Natureza deste documento:** registro conceitual e exploratório.  
**Status:** não normativo para implementação.  
**Importante:** este documento consolida conceitos, distinções e possibilidades discutidos. Não aprova arquitetura técnica definitiva, não define esquema de banco, convenção final de paths, APIs, rotinas, triggers, políticas de segurança ou cronograma, e não autoriza alterações no código ou na infraestrutura. Qualquer decisão de implementação dependerá de análise e aprovação próprias.

## 1. BBC e BCE são bases distintas

- **BBC — Base Bruta de Conhecimento:** camada destinada a preservar materiais brutos e resultados primários associados às missões e aos processos de extração.
- **BCE — Base de Conhecimento Evolutivo:** camada de conhecimento curado, estruturado e organizado por temas/domínios. O módulo Curador consome materiais da BBC e produz DOMs que compõem a BCE.
- A BBC não se confunde com a BCE: a primeira preserva materiais e resultados; a segunda representa conhecimento após curadoria.

## 2. Princípio de preservação dos resultados gerados pelo SOFIA

O SOFIA deve preservar os resultados que suas próprias missões produzem. Artefatos gerados durante a execução — por exemplo, imagens, documentos, planilhas, PDFs, SVGs e outros arquivos — são resultados próprios da missão e devem ser considerados conteúdo permanente associado a ela.

O sistema pode registrar qual agente, conta e plataforma executaram a missão e produziram cada artefato. Entretanto, a recuperação futura não pode depender da disponibilidade da plataforma executora. Credenciais/API podem expirar, o usuário pode desconectar ou encerrar a conta, permissões podem mudar e conversas podem ficar inacessíveis.

Assim, a BBC é concebida como fonte permanente dos resultados da missão; a plataforma executora é fonte de execução e procedência, não o repositório definitivo.

## 3. Procedência e autoria

O registro de autoria e procedência é considerado necessário. Como conceito, esses metadados podem identificar agente executor, titular da conta, plataforma, execução/conversa de origem, referência original, momento de geração e identificação do artefato preservado.

O registro de procedência não substitui a cópia do artefato na BBC nem deve ser interpretado como dependência de acesso futuro à origem.

## 4. Materiais extraídos de fontes externas

O SWE pode extrair materiais de redes sociais, e-mails, transcrições, vídeos, áudios, Google Docs e outras fontes externas. Esses materiais são insumos de curadoria, não resultados primários gerados pelo SOFIA.

Como organização conceitual, foi discutido um subdiretório específico, denominado provisoriamente `artifacts/`, para reunir os artefatos extraídos de fontes externas. Os nomes internos desses artefatos são atribuídos pelo sistema (por exemplo, `task101.algumacoisa.001.xls`, `task101.algumacoisa.001.png` ou `task101.algumacoisa.001.svg`).

O manifesto associado a esse conjunto relaciona cada identificador/nome interno à referência correspondente na origem (por exemplo, o arquivo interno `task101.algumacoisa.001.xls` corresponde a `planilha_de_vendas_novembro_2026.xls` na fonte original). O identificador interno é a referência do objeto armazenado; os dados de origem preservam sua procedência.

A ideia de usar o manifesto como base de uma eventual limpeza refere-se aos artefatos externos nele identificados, não a arquivos escolhidos apenas por seu nome original ou por estarem dentro de um diretório.

## 5. Retenção conceitual

- **Documentação da missão:** deve permanecer preservada, incluindo descrição da missão, ORIGINAL_REQUEST, TR, FR (Final Report), FOR, OR, checkpoints, handoffs e demais registros produzidos no ciclo de vida da missão.
- **Artefatos gerados pela própria missão:** devem permanecer preservados como resultados únicos da execução, independentemente de quem executou ou da plataforma em que foram inicialmente produzidos.
- **Materiais extraídos de fontes externas:** no comportamento padrão discutido, podem ser eliminados da BBC após a curadoria bem-sucedida, pois a fonte permanece em sua localização original. A documentação da missão e o manifesto de procedência permanecem.
- **Preservação adicional de materiais externos:** o MeshWalker poderá, como serviço extra e configurável, optar por manter esses materiais na BBC como cópia de segurança, para o caso de perder acesso às fontes originais.

A possibilidade de limpeza é limitada aos materiais externos explicitamente identificados como extraídos. Não significa eliminar o diretório da missão, sua documentação, seus resultados gerados ou seu histórico.

## 6. Distinção entre conceito e implementação

Os exemplos de diretórios, nomes de arquivos, manifesto e regras de retenção deste documento ilustram os conceitos discutidos. Não estabelecem, por si só, decisões técnicas definitivas. Permanecem em aberto, para análise futura, detalhes como formato do manifesto, modelo de metadados, estrutura final de armazenamento, mecanismos de confirmação da curadoria, idempotência e segurança da limpeza, recuperação, versionamento, integração com banco e Storage, e configuração comercial da retenção adicional.

**Regra de interpretação:** este documento registra entendimento conceitual vigente para orientar discussões futuras. Nenhuma implementação deve ser inferida ou executada apenas com base neste texto.
