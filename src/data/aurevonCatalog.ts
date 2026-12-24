import { AurevonPlanTier, AurevonRule, AurevonAssistantConfig, AurevonUsageStats } from '../../types';

export const DEFAULT_AUREVON_CONFIG: AurevonAssistantConfig = {
  assistantName: 'AUREVON AI',
  companyDisplayName: 'MM Car Auto Center',
  segment: 'HIBRIDO_AUTOMOTIVO',
  planTier: 'INTELIGENCIA_TOTAL',
  personality: 'EXECUTIVO',
  customInstructions:
    'Atue com precisão executiva, nunca invente preços, lucros ou prazos. Sempre consulte os dados reais via ferramentas antes de responder números financeiros ou operacionais.',
  enabledTools: [
    'consultar_faturamento',
    'consultar_lucro',
    'consultar_despesas',
    'listar_ordens_pendentes',
    'consultar_estoque',
    'consultar_comissoes_equipe',
    'consultar_clientes_e_cobrancas',
    'executar_acao_sistema'
  ],
  monthlyMessageLimit: 3000,
  allowSensitiveActionsWithConfirmation: true,
  pushNotificationsEnabled: true,
  updatedAt: new Date().toISOString()
};

export const DEFAULT_AUREVON_RULES: AurevonRule[] = [
  {
    id: 'rule-os-stalled',
    name: 'Ordens de Serviço paradas no pátio',
    description: 'Alerta quando uma OS ativa fica sem movimentação acima do limite configurado.',
    trigger: 'OS_PARADA_HORAS',
    thresholdValue: 48,
    cooldownHours: 12,
    priority: 'WARNING',
    targetRoles: ['Dono', 'Gerente', 'Recepção'],
    actionType: 'NOTIFICAR_E_PUSH',
    active: true,
    lastAlertedKeys: {},
    createdAt: new Date().toISOString()
  },
  {
    id: 'rule-budget-no-reply',
    name: 'Orçamentos aguardando retorno do cliente',
    description: 'Identifica orçamentos enviados que ultrapassaram o prazo sem aprovação para follow-up comercial.',
    trigger: 'ORCAMENTO_SEM_RESPOSTA_DIAS',
    thresholdValue: 7,
    cooldownHours: 24,
    priority: 'WARNING',
    targetRoles: ['Dono', 'Gerente', 'Recepção'],
    actionType: 'CRIAR_TAREFA_E_ALERTA',
    active: true,
    lastAlertedKeys: {},
    createdAt: new Date().toISOString()
  },
  {
    id: 'rule-payment-overdue',
    name: 'Pagamentos pendentes ou atrasados',
    description: 'Monitora ordens concluídas ou faturadas com pagamento em aberto após o vencimento.',
    trigger: 'PAGAMENTO_ATRASADO_DIAS',
    thresholdValue: 7,
    cooldownHours: 24,
    priority: 'CRITICAL',
    targetRoles: ['Dono', 'Gerente'],
    actionType: 'NOTIFICAR_E_PUSH',
    active: true,
    lastAlertedKeys: {},
    createdAt: new Date().toISOString()
  },
  {
    id: 'rule-low-stock',
    name: 'Peças em nível crítico de estoque',
    description: 'Detecta itens no almoxarifado abaixo ou no limite mínimo configurado.',
    trigger: 'ESTOQUE_PECA_MINIMO',
    thresholdValue: 1,
    cooldownHours: 12,
    priority: 'WARNING',
    targetRoles: ['Dono', 'Gerente', 'Estoque'],
    actionType: 'NOTIFICAR_INTERNO',
    active: true,
    lastAlertedKeys: {},
    createdAt: new Date().toISOString()
  },
  {
    id: 'rule-motors-stagnant',
    name: 'Veículos parados na loja (Motors)',
    description: 'Avisa quando um veículo do estoque da loja atinge dias críticos sem venda, imobilizando capital.',
    trigger: 'VEICULO_LOJA_PARADO_DIAS',
    thresholdValue: 60,
    cooldownHours: 24,
    priority: 'CRITICAL',
    targetRoles: ['Dono', 'Gerente'],
    actionType: 'NOTIFICAR_E_PUSH',
    active: true,
    lastAlertedKeys: {},
    createdAt: new Date().toISOString()
  },
  {
    id: 'rule-lead-followup',
    name: 'Leads interessados sem retorno comercial',
    description: 'Lembra vendedores sobre clientes que demonstraram interesse em veículos e estão sem retorno.',
    trigger: 'LEAD_SEM_RETORNO_DIAS',
    thresholdValue: 3,
    cooldownHours: 24,
    priority: 'INFO',
    targetRoles: ['Dono', 'Gerente', 'Recepção'],
    actionType: 'CRIAR_TAREFA_E_ALERTA',
    active: true,
    lastAlertedKeys: {},
    createdAt: new Date().toISOString()
  }
];

export const DEFAULT_AUREVON_USAGE: AurevonUsageStats = {
  totalMessages: 0,
  totalToolCalls: 0,
  totalTokensEstimated: 0,
  totalErrors: 0,
  estimatedCostBrl: 0,
  lastResetAt: new Date().toISOString(),
  dailyLog: []
};

export interface AurevonCommercialPlan {
  id: AurevonPlanTier;
  number: string;
  name: string;
  audience: string;
  subtitle: string;
  monthlyLimitLabel: string;
  features: string[];
  highlighted?: boolean;
}

export const AUREVON_PLANS: AurevonCommercialPlan[] = [
  {
    id: 'ESSENCIAL',
    number: 'PLANO 01',
    name: 'Essencial',
    audience: 'Para empresas que precisam organizar a operação',
    subtitle: 'Organização e controle operacional completo',
    monthlyLimitLabel: 'Sistema + Relatórios + Agenda + Treinamento',
    features: [
      'Sistema de gestão personalizado por nicho',
      'Painel administrativo e controle de caixa',
      'Controle financeiro com DRE e contas a pagar/receber',
      'Relatórios e notas em A4 / PDF',
      'Agenda, cadastro de clientes e histórico completo',
      'Implantação, configuração inicial e treinamento da equipe'
    ]
  },
  {
    id: 'AUTOMATIZADO',
    number: 'PLANO 02',
    name: 'Automatizado',
    audience: 'Para equipes que perdem tempo no WhatsApp e follow-up',
    subtitle: 'Sistema completo + bots de atendimento e réguas',
    monthlyLimitLabel: 'Tudo do Essencial + Bots de Atendimento + Regras',
    features: [
      'Tudo incluído no Plano Essencial',
      'Bot de atendimento e recepção integrado ao WhatsApp',
      'Pré-agendamentos automatizados sem inventar horários',
      'Aviso automático de veículo pronto e pós-venda',
      'Lembretes de revisão preventiva por data ou KM',
      'Acompanhamento de orçamentos e cobrança inteligente'
    ]
  },
  {
    id: 'INTELIGENCIA_TOTAL',
    number: 'PLANO 03',
    name: 'Inteligência Total',
    audience: 'Para donos que querem IA consultiva, monitoramento e push',
    subtitle: 'Sistema + automações + AUREVON AI Nível 3',
    monthlyLimitLabel: 'Tudo do Automatizado + AUREVON AI + Push + Ferramentas',
    highlighted: true,
    features: [
      'Tudo incluído no Plano Automatizado',
      'AUREVON AI (Nível 3) com consulta em linguagem natural',
      'Motor de ferramentas controladas com auditoria e confirmação humana',
      'Monitoramento proativo 24h com alertas sem duplicidade',
      'Notificações internas e push no dispositivo do proprietário',
      'Indicadores avançados de lucro real, estoque parado e comissões'
    ]
  }
];

export const METODO_AUREVON_STEPS = [
  {
    step: '01',
    title: 'Diagnóstico (30–40 min)',
    description: 'Entender a empresa, observar a equipe e mapear quem responde WhatsApp, tempo de orçamentos sem resposta e controle de lucro.'
  },
  {
    step: '02',
    title: 'Mapeamento dos Processos',
    description: 'Desenhar o fluxo real atual da operação e apontar gargalos repetitivos, retrabalho e pontos de perda financeira.'
  },
  {
    step: '03',
    title: 'Proposta Personalizada',
    description: 'Apresentar os problemas identificados, o plano AUREVON adequado, benefícios mensuráveis e cronograma de entrega.'
  },
  {
    step: '04',
    title: 'Desenvolvimento',
    description: 'Configurar ou construir o sistema multi-tenant isolado, ferramentas de IA, regras de monitoramento e automações.'
  },
  {
    step: '05',
    title: 'Implementação & Treinamento',
    description: 'Subir dados reais, cadastrar usuários e permissões por setor, conectar dispositivos e treinar a equipe na prática.'
  },
  {
    step: '06',
    title: 'Acompanhamento de ROI',
    description: 'Medir horas economizadas por mês, atendimentos executados, orçamentos recuperados e evolução da margem de lucro.'
  }
];

export interface AurevonBotSpec {
  name: string;
  channel: 'Sistema' | 'WhatsApp / Site' | 'WhatsApp / Sistema / Site' | 'WhatsApp' | 'Sistema / WhatsApp';
  role: string;
  description: string;
}

export const AUREVON_BOTS_CATALOG: AurevonBotSpec[] = [
  { name: 'Assistente de Gestão (Jarvis)', channel: 'Sistema', role: 'Diretoria', description: 'Responde faturamento, lucro líquido, despesas, gargalos e comparativos mensais.' },
  { name: 'Analista Financeiro IA', channel: 'Sistema', role: 'Financeiro', description: 'Analisa fluxo de caixa, contas a pagar/receber e margem por serviço ou veículo.' },
  { name: 'Assistente de Estoque', channel: 'Sistema', role: 'Almoxarifado / Loja', description: 'Identifica peças em ruptura, veículos parados 30/60/90d e capital imobilizado.' },
  { name: 'Assistente Comercial', channel: 'Sistema', role: 'Vendas', description: 'Prioriza leads sem retorno e identifica clientes para propostas enviadas.' },
  { name: 'Bot de Atendimento ao Cliente', channel: 'WhatsApp / Site', role: 'Recepção 24h', description: 'Recebe clientes, coleta modelo/placa/sintoma e consulta dados autorizados.' },
  { name: 'Bot de Agendamento', channel: 'WhatsApp / Sistema / Site', role: 'Agenda', description: 'Consulta disponibilidade da oficina ou loja e encaminha confirmação humana.' },
  { name: 'Bot de Pós-Venda', channel: 'WhatsApp', role: 'Retenção', description: 'Executa contatos de 1 dia, 7 dias, 30 dias e coleta avaliação de satisfação.' },
  { name: 'Bot de Recuperação de Clientes', channel: 'WhatsApp', role: 'Reativação', description: 'Identifica veículos ausentes há 6 meses e dispara convite de revisão preventiva.' },
  { name: 'Gerador de Relatórios Inteligentes', channel: 'Sistema', role: 'Diretoria', description: 'Consolida fechamentos semanais/mensais e resume pontos críticos.' },
  { name: 'Assistente de Produtividade', channel: 'Sistema', role: 'Operação', description: 'Acompanha tempo de execução por mecânico, retrabalho e entregas no prazo.' },
  { name: 'Bot Consultor de Veículos/Produtos', channel: 'WhatsApp / Site', role: 'Catálogo', description: 'Apresenta carros ou produtos disponíveis respeitando tabela autorizada.' },
  { name: 'Bot de Cobrança Automatizada', channel: 'Sistema / WhatsApp', role: 'Cobrança', description: 'Detecta faturas pendentes e prepara mensagens graduais para autorização.' }
];

export interface AutomationCatalogItem {
  id: string;
  segment: 'Oficina Mecânica' | 'Loja de Veículos' | 'Comércio & Varejo' | 'Restaurantes' | 'Imobiliárias' | 'Clínicas & Salões';
  title: string;
  problem: string;
  solution: string;
  benefit: string;
}

export const AUREVON_30_AUTOMATIONS: AutomationCatalogItem[] = [
  // 1-8 Oficina Mecânica
  { id: 'auto-01', segment: 'Oficina Mecânica', title: 'Orçamento Estruturado Instantâneo', problem: 'Orçamentos demorados em papel ou áudios soltos atrasam a aprovação.', solution: 'Mecânico ou recepção seleciona peças e mão de obra; sistema monta documento A4 e link WhatsApp.', benefit: 'Reduz tempo de orçamento de 25 min para 2 min.' },
  { id: 'auto-02', segment: 'Oficina Mecânica', title: 'Aviso Automático de Veículo Pronto', problem: 'Recepção esquece de avisar clientes e o pátio fica congestionado.', solution: 'Ao mover a OS para Pronto, dispara alerta e mensagem pronta de retirada.', benefit: 'Giro de pátio até 35% mais rápido.' },
  { id: 'auto-03', segment: 'Oficina Mecânica', title: 'Lembrete de Revisão Preventiva (6 meses / KM)', problem: 'Clientes não retornam por falta de acompanhamento pós-serviço.', solution: 'Motor identifica OS concluídas há 180 dias ou próxima revisão e agenda contato.', benefit: 'Aumenta recorrência sem custo de tráfego pago.' },
  { id: 'auto-04', segment: 'Oficina Mecânica', title: 'Baixa Automática de Peças & Ruptura', problem: 'Peças somem do estoque sem baixa e faltam no meio da montagem.', solution: 'Requisição e OS aprovada descontam saldo real e geram alerta de estoque mínimo.', benefit: 'Elimina furo de estoque e compras emergenciais.' },
  { id: 'auto-05', segment: 'Oficina Mecânica', title: 'Alerta de OS Parada (+48h)', problem: 'Carros esquecidos no elevador travam faturamento e irritam o dono.', solution: 'Regra de monitoramento mede horas sem atualização e envia alerta ao gerente.', benefit: 'Zero gargalos ocultos no pátio.' },
  { id: 'auto-06', segment: 'Oficina Mecânica', title: 'Follow-up de Orçamento Sem Resposta (+7d)', problem: 'Orçamentos enviados morrem sem cobrança de resposta.', solution: 'IA sinaliza orçamentos parados e prepara mensagem de retomada comercial.', benefit: 'Recupera até 20% dos orçamentos pendentes.' },
  { id: 'auto-07', segment: 'Oficina Mecânica', title: 'Cobrança Inteligente de Débitos', problem: 'Notas pendentes passam semanas sem lembrete formal.', solution: 'Monitoramento classifica atrasos (aviso, formal, final) para disparo controlado.', benefit: 'Reduz inadimplência e melhora fluxo de caixa.' },
  { id: 'auto-08', segment: 'Oficina Mecânica', title: 'Produtividade & Checklist Digital de Qualidade', problem: 'Retrabalhos por falta de conferência final ou torque.', solution: 'Cronômetro por mecânico + checklist obrigatório de saída antes de liberar OS.', benefit: 'Queda drástica em garantias e retrabalhos.' },

  // 9-15 Loja de Veículos (AUREVON Motors)
  { id: 'auto-09', segment: 'Loja de Veículos', title: 'Cálculo Automático de Lucro Real por Carro', problem: 'Lojista olha apenas venda menos compra e ignora reformas.', solution: 'Fórmula nativa Lucro = Venda - Compra - Despesas em cada unidade.', benefit: 'Visão exata da margem real por placa.' },
  { id: 'auto-10', segment: 'Loja de Veículos', title: 'Alerta de Estoque Parado (30 / 60 / 90 dias)', problem: 'Carros encalhados consomem capital de giro e desvalorizam.', solution: 'Ranking automático por dias em estoque e alerta crítico acima de 60 dias.', benefit: 'Destrava dinheiro parado no pátio.' },
  { id: 'auto-11', segment: 'Loja de Veículos', title: 'Alerta de Capital Imobilizado & FIPE', problem: 'Preços desalinhados com mercado reduzem procura.', solution: 'Comparação direta com referência FIPE cadastrada e total investido no estoque.', benefit: 'Precificação competitiva com proteção de margem.' },
  { id: 'auto-12', segment: 'Loja de Veículos', title: 'Comissão Automática de Vendedores', problem: 'Fechamento manual de comissões gera erros e conflitos.', solution: 'Cada venda calcula e registra comissão vinculada ao vendedor no fechamento.', benefit: 'Transparência total e fechamento mensal instantâneo.' },
  { id: 'auto-13', segment: 'Loja de Veículos', title: 'Match Automático de Lead x Novo Veículo', problem: 'Carro procurado por cliente chega na loja e vendedor não lembra de avisar.', solution: 'Ao cadastrar novo carro, sistema cruza modelo/faixa com leads abertos.', benefit: 'Vendas rápidas logo na entrada do veículo.' },
  { id: 'auto-14', segment: 'Loja de Veículos', title: 'Lembrete de Lead Sem Retorno (+3 dias)', problem: 'Interessados esfriam por falta de retorno do vendedor.', solution: 'Bot comercial identifica negociações paradas e notifica responsável.', benefit: 'Aumenta conversão de propostas enviadas.' },
  { id: 'auto-15', segment: 'Loja de Veículos', title: 'Consulta Executiva de Desempenho via Chat IA', problem: 'Dono precisa abrir várias planilhas para saber lucro e vendas do mês.', solution: 'Pergunta direta no AUREVON AI retorna vendas, despesas, lucro e comissões reais.', benefit: 'Decisões estratégicas em segundos pelo celular.' },

  // 16-20 Comércio & Varejo
  { id: 'auto-16', segment: 'Comércio & Varejo', title: 'Reposição Preditiva de Giro Alto', problem: 'Produtos campeões de venda acabam antes do pedido ao fornecedor.', solution: 'Gatilho de estoque mínimo com lista sugerida de compra por fornecedor.', benefit: 'Evita perda de vendas na prateleira.' },
  { id: 'auto-17', segment: 'Comércio & Varejo', title: 'Curva ABC de Produtos Campeões', problem: 'Capital gasto em mercadorias que não giram.', solution: 'Análise automática de margem e volume por SKU.', benefit: 'Compra mais inteligente e maior lucro líquido.' },
  { id: 'auto-18', segment: 'Comércio & Varejo', title: 'Catálogo Inteligente no WhatsApp/Site', problem: 'Equipe gasta horas respondendo preço e disponibilidade básica.', solution: 'Bot consulta estoque autorizado e responde em segundos.', benefit: 'Atendimento instantâneo 24h sem inventar preços.' },
  { id: 'auto-19', segment: 'Comércio & Varejo', title: 'Fechamento de Caixa Automatizado', problem: 'Divergências entre PIX, cartão e dinheiro no fim do dia.', solution: 'Conciliação assistida por método de pagamento com auditoria.', benefit: 'Fechamento seguro em menos de 5 minutos.' },
  { id: 'auto-20', segment: 'Comércio & Varejo', title: 'Reativação de Clientes Inativos', problem: 'Clientes compram uma vez e não voltam.', solution: 'Régua automática para clientes sem compra há 45–60 dias.', benefit: 'Aumento contínuo de LTV.' },

  // 21-24 Restaurantes
  { id: 'auto-21', segment: 'Restaurantes', title: 'Bot de Reservas & Pedidos Guiados', problem: 'WhatsApp congestionado no horário de pico perde pedidos.', solution: 'Assistente coleta pedido/reserva, valida horário e envia para fila humana.', benefit: 'Zero perda de atendimento nos horários de pico.' },
  { id: 'auto-22', segment: 'Restaurantes', title: 'Baixa por Ficha Técnica de Ingredientes', problem: 'Desperdício e falta de insumos não aparecem no financeiro.', solution: 'Cada prato vendido abate gramagem dos insumos do estoque.', benefit: 'Controle real de CMV.' },
  { id: 'auto-23', segment: 'Restaurantes', title: 'Monitoramento de Tempo de Entrega', problem: 'Pedidos atrasados geram avaliações negativas.', solution: 'Alerta interno automático se comanda exceder SLA da cozinha/entrega.', benefit: 'Maior satisfação e nota nas plataformas.' },
  { id: 'auto-24', segment: 'Restaurantes', title: 'Análise de Desperdício & Pratos Mais Rentáveis', problem: 'Cardápio com itens que dão trabalho mas pouco lucro.', solution: 'IA cruza vendas x custo de ficha técnica.', benefit: 'Engenharia de cardápio orientada a lucro.' },

  // 25-27 Imobiliárias
  { id: 'auto-25', segment: 'Imobiliárias', title: 'Qualificação Automática de Interessados', problem: 'Corretores perdem tempo com leads fora do perfil.', solution: 'Bot coleta faixa de valor, bairro e finalidade antes de encaminhar.', benefit: 'Corretor foca apenas em visitas qualificadas.' },
  { id: 'auto-26', segment: 'Imobiliárias', title: 'Match de Imóveis & Alerta de Visita', problem: 'Imóvel novo entra na carteira sem aviso aos compradores antigos.', solution: 'Cruzamento automático de perfil + agendamento guiado de visita.', benefit: 'Acelera fechamento de vendas e locações.' },
  { id: 'auto-27', segment: 'Imobiliárias', title: 'Follow-up de Propostas em Negociação', problem: 'Negociações esfriam por falta de retorno coordenado.', solution: 'Lembretes programados no funil para o corretor responsável.', benefit: 'Mais contratos assinados no mês.' },

  // 28-30 Clínicas & Salões
  { id: 'auto-28', segment: 'Clínicas & Salões', title: 'Confirmação Automática de Horário (24h antes)', problem: 'Faltas (no-show) deixam horários ociosos sem faturamento.', solution: 'Disparo automático 24h antes com confirmação e encaixe de lista de espera.', benefit: 'Redução de até 60% nas faltas.' },
  { id: 'auto-29', segment: 'Clínicas & Salões', title: 'Lembrete de Retorno / Manutenção Periódica', problem: 'Paciente/cliente esquece o prazo de retorno.', solution: 'Gatilho por procedimento (30/90/180 dias) convida para novo agendamento.', benefit: 'Agenda cheia com previsibilidade.' },
  { id: 'auto-30', segment: 'Clínicas & Salões', title: 'Resumo Executivo para Dono/Gestor', problem: 'Falta clareza rápida de faturamento por profissional e repasses.', solution: 'Consulta no AUREVON AI detalha atendimentos, receita e comissões.', benefit: 'Gestão financeira simplificada no celular.' }
];

export interface AurevonPromptTemplate {
  id: string;
  code: string;
  title: string;
  purpose: string;
  prompt: string;
}

export const AUREVON_PROMPTS_LIBRARY: AurevonPromptTemplate[] = [
  {
    id: 'prompt-01',
    code: 'PROMPT 01',
    title: 'Construir Sistema Empresarial do Zero',
    purpose: 'Criar plataforma completa multi-tenant com gestão, automações e base preparada para IA.',
    prompt: `Atue como arquiteto de software sênior, desenvolvedor full-stack e especialista em automação empresarial.\nSua missão é desenvolver um sistema completo para o segmento: [NICHO].\n\n1. Diagnóstico do segmento: identifique processos, tarefas repetitivas e oportunidades de automação antes de codar.\n2. Sistema de gestão: Dashboard, Clientes, Produtos/Veículos, Operacional, Financeiro, Agenda, Relatórios A4/PDF, Histórico e Permissões.\n3. Arquitetura para IA: prepare ferramentas controladas, multi-tenancy (tenant_id), auditoria e zero dados inventados.\n4. Execução: apresente arquitetura primeiro e desenvolva por módulos com testes reais.`
  },
  {
    id: 'prompt-02',
    code: 'PROMPT 02',
    title: 'Adicionar Bot de IA a Sistema Existente',
    purpose: 'Integrar assistente inteligente sobre o sistema atual sem reconstruir ou duplicar banco.',
    prompt: `Adicione um assistente de inteligência artificial ao sistema existente SEM reconstruí-lo.\nPrimeiro analise a arquitetura, banco de dados, autenticação, permissões e módulos atuais.\nImplemente chat dentro do sistema com histórico, ferramentas seguras de consulta (sem SQL livre gerado pelo modelo), respeito estrito às permissões e isolamento por empresa, registro em auditoria e confirmação humana para ações financeiras ou destrutivas.`
  },
  {
    id: 'prompt-03',
    code: 'PROMPT 03',
    title: 'Bot de Gestão Empresarial (Dono / Diretoria)',
    purpose: 'Assistente interno para consultar lucro real, faturamento, estoque parado e comissões.',
    prompt: `Desenvolva o Bot de Gestão AUREVON para proprietário e administradores dentro do sistema.\nDeve consultar faturamento, lucro real, despesas, vendas, estoque/veículos parados, produtividade, comissões e comparativos entre períodos.\nNunca invente números: use ferramentas do backend com os dados reais e informe claramente caso faltem registros.`
  },
  {
    id: 'prompt-04',
    code: 'PROMPT 04',
    title: 'Bot de Atendimento WhatsApp (Cloud API)',
    purpose: 'Integração oficial Meta WhatsApp Cloud API com coleta de dados e encaminhamento humano.',
    prompt: `Implemente atendimento automatizado via WhatsApp Business Cloud API oficial.\nInclua webhooks, envio autenticado, identificação do cliente, coleta de dados e pré-agendamento, painel para visualizar/assumir conversas e FAQ configurável.\nRegra rígida: nunca inventar preços, prazos ou confirmar horários sem consultar disponibilidade autorizada.`
  },
  {
    id: 'prompt-05',
    code: 'PROMPT 05',
    title: 'Bot Widget para Site ou Aplicativo',
    purpose: 'Assistente embarcado no site/app com identidade visual da marca e captura de leads.',
    prompt: `Desenvolva um widget conversacional para site ou aplicativo da empresa cliente.\nO bot apresenta serviços/produtos autorizados, responde dúvidas frequentes, capta dados de interessados como leads comerciais no sistema e transfere para atendimento humano quando necessário.`
  },
  {
    id: 'prompt-06',
    code: 'PROMPT 06',
    title: 'Motor de Monitoramento & Automações Internas',
    purpose: 'Regras baseadas em gatilho, condição, cooldown anti-duplicidade e histórico de execução.',
    prompt: `Crie o módulo de automações e monitoramento contínuo com regras configuráveis (gatilho, limite/condição, ação, prioridade, status ativo/inativo, cooldown anti-duplicidade e histórico de execução).\nExecute verificações determinísticas sem desperdício de chamadas à API de IA e dispare notificações internas e push quando uma condição real for atingida.`
  },
  {
    id: 'prompt-07',
    code: 'PROMPT 07',
    title: 'Implementar Nova Funcionalidade Sem Regressões',
    purpose: 'Evolução incremental segura aproveitando serviços e esquema de dados já existentes.',
    prompt: `Analise como o sistema atual opera antes de editar.\nAproveite a arquitetura, autenticação e serviços existentes, não remova funcionalidades em produção, adicione a nova funcionalidade solicitada mantendo isolamento multi-tenant, valide build/lint e documente arquivos alterados e como testar.`
  }
];
