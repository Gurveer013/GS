export type Role = 'owner' | 'manager' | 'employee';

export type CurrencyCode = 'INR' | 'USD' | 'EUR' | 'GBP';

export type NavSectionId =
  | 'overview'
  | 'upload'
  | 'business-intelligence'
  | 'sales'
  | 'gst'
  | 'financial'
  | 'products'
  | 'inventory'
  | 'customers'
  | 'marketing'
  | 'risks'
  | 'growth'
  | 'simulator'
  | 'assistant'
  | 'reports'
  | 'actions'
  | 'settings';

export interface BusinessProfile {
  id: string;
  name: string;
  category: string;
  currency: CurrencyCode;
  isDemo: boolean;
  createdAt: string;
}

export interface UserAccount {
  id: string;
  businessId: string;
  fullName: string;
  email: string;
  role: Role;
  active: boolean;
  mustChangePassword: boolean;
  createdAt: string;
  lastLoginAt?: string;
}

export interface ProductRecord {
  id: string;
  businessId: string;
  name: string;
  sku?: string;
  category?: string;
  sellingPrice: number | null;
  purchaseCost: number | null;
  stockQty: number | null;
  reorderLevel: number | null;
  updatedAt: string;
}

export interface LedgerTransaction {
  id: string;
  businessId: string;
  date: string; // YYYY-MM-DD
  type: 'sale' | 'expense';
  category: string;
  description: string;
  productId?: string;
  productName?: string;
  quantity?: number | null;
  unitPrice?: number | null;
  unitCost?: number | null;
  amount: number;
  discountAmount?: number;
  gstRate?: number | null;
  isTaxable?: boolean;
  customerId?: string;
  customerName?: string;
  orderId?: string;
  source: 'manual' | 'quick-ledger' | 'upload' | 'sample';
  batchId?: string;
}

export interface MarketingCampaign {
  id: string;
  businessId: string;
  name: string;
  channel: string;
  startDate: string;
  endDate: string;
  budget: number;
  expenditure: number;
  leadsGenerated: number | null;
  newCustomers: number | null;
  ordersGenerated: number | null;
  attributedRevenue: number | null;
  notes?: string;
  createdAt: string;
}

export type ActionStatus = 'pending' | 'in_progress' | 'completed';

export interface ActionItem {
  id: string;
  businessId: string;
  insightKey: string;
  title: string;
  problem: string;
  evidence: string;
  possibleCause: string;
  financialImpact: string;
  solution: string;
  priorityScore: number;
  priority: 'Critical' | 'High' | 'Medium' | 'Low';
  difficulty: 'Low' | 'Medium' | 'High';
  estimatedImprovement: string;
  timeframe: string;
  successMeasurement: string;
  status: ActionStatus;
  notes: string;
  actualOutcome?: string;
  createdAt: string;
  updatedAt: string;
}

export interface GstConfig {
  businessId: string;
  registrationStatus: 'regular' | 'composition' | 'unregistered';
  defaultRate: number; // e.g., 5, 12, 18, 28
  supplyType: 'intra_state' | 'inter_state';
  gstinNote?: string;
  taxablePurchaseOverride?: number | null;
}

export interface UploadBatch {
  id: string;
  businessId: string;
  filename: string;
  fileType: string;
  uploadedAt: string;
  rawRowCount: number;
  cleanRowCount: number;
  duplicateCount: number;
  missingValueCount: number;
  unusualValueCount: number;
  dataQualityScore: number;
  columnMappings: Record<string, string>;
  warnings: string[];
  rawPreview: Record<string, unknown>[];
}

export interface AuditRecord {
  id: string;
  businessId: string;
  actorId: string;
  actorName: string;
  actorRole: Role;
  action: string;
  target: string;
  details: string;
  timestamp: string;
}

export interface BusinessDataset {
  business: BusinessProfile;
  products: ProductRecord[];
  transactions: LedgerTransaction[];
  campaigns: MarketingCampaign[];
  actions: ActionItem[];
  gstConfig: GstConfig;
  uploadBatches: UploadBatch[];
}

export type ProductTrendRank = 'Very High' | 'High' | 'Moderate' | 'Low' | 'Very Low';

export interface ProductAnalytics {
  productId: string;
  name: string;
  category: string;
  sellingPrice: number | null;
  purchaseCost: number | null;
  quantitySold: number;
  revenue: number;
  cogs: number | null;
  grossProfit: number | null;
  grossMarginPct: number | null;
  revenueSharePct: number;
  recentPeriodRevenue: number;
  previousPeriodRevenue: number;
  revenueChangePct: number | null;
  trendRank: ProductTrendRank;
  isTied: boolean;
  tiedWith: string[];
  stockQty: number | null;
  reorderLevel: number | null;
  stockValue: number | null;
  stockStatus: 'In Stock' | 'Low Stock' | 'Out of Stock' | 'Overstock' | 'Stock Not Provided';
  movementVelocity: 'Fast-Moving' | 'Steady' | 'Slow-Moving' | 'No Recent Sales';
  estimatedReorderUnits: number | null;
}

export interface ForecastHorizon {
  periodLabel: string;
  monthsAhead: number;
  lowestPrediction: number | null;
  averagePrediction: number | null;
  highestPrediction: number | null;
}

export interface ForecastResult {
  metric: 'revenue' | 'expense' | 'profit';
  dataSufficiencyStatus: 'Sufficient' | 'Limited' | 'Insufficient';
  monthsAvailable: number;
  modelUsed: string;
  uncertaintyExplanation: string;
  limitationReason: string | null;
  horizons: ForecastHorizon[];
  chartSeries: Array<{
    period: string;
    actual?: number;
    lowest?: number;
    average?: number;
    highest?: number;
    isForecast: boolean;
  }>;
}

export interface MonthlyPeriodSummary {
  month: string; // YYYY-MM
  label: string;
  revenue: number;
  expenses: number;
  cogs: number | null;
  grossProfit: number | null;
  netProfit: number;
  netMarginPct: number | null;
  expenseRatioPct: number | null;
  orderCount: number;
  unitsSold: number;
  marketingSpend: number;
}

export interface FormulaTrace {
  metric: string;
  formula: string;
  inputsUsed: string;
  valueDisplay: string;
  dataLabel: 'Calculated Result' | 'Estimated Opportunity' | 'Insufficient Data';
}

export interface StructuredInsight {
  key: string;
  category: 'profit_leakage' | 'cross_module' | 'risk' | 'growth';
  title: string;
  problem: string;
  evidence: string;
  possibleCause: string;
  isHypothesis: boolean;
  financialImpact: string;
  estimatedImpactValue: number;
  recommendedAction: string;
  priority: 'Critical' | 'High' | 'Medium' | 'Low';
  priorityScore: number;
  priorityBreakdown: {
    urgency: number;
    financialImpact: number;
    evidenceQuality: number;
    implementationEase: number;
  };
  difficulty: 'Low' | 'Medium' | 'High';
  estimatedImprovement: string;
  timeframe: string;
  successMeasurement: string;
  dataLabel: 'Calculated Result' | 'AI Interpretation' | 'Estimated Opportunity';
}

export interface GstSummaryResult {
  registrationStatus: 'regular' | 'composition' | 'unregistered';
  supplyType: 'intra_state' | 'inter_state';
  appliedRate: number;
  taxableSales: number;
  nonTaxableSales: number;
  taxablePurchases: number;
  outputGstEstimate: number;
  inputGstEstimate: number;
  netGstPayable: number;
  cgstEstimate: number;
  sgstEstimate: number;
  igstEstimate: number;
  periodBreakdown: Array<{
    period: string;
    taxableSales: number;
    nonTaxableSales: number;
    outputGst: number;
    inputGst: number;
    netGst: number;
  }>;
  notes: string[];
}

export interface AnalyticsSnapshot {
  generatedAt: string;
  dateRange: { start: string | null; end: string | null };
  dataQualityScore: number;
  dataAvailability: {
    hasSales: boolean;
    hasExpenses: boolean;
    hasProducts: boolean;
    hasProductCosts: boolean;
    hasInventory: boolean;
    hasCustomers: boolean;
    hasMarketing: boolean;
    monthsCount: number;
    missingCapabilities: string[];
  };
  kpis: {
    totalRevenue: number;
    totalExpenses: number;
    totalCogs: number | null;
    grossProfit: number | null;
    netProfit: number;
    grossMarginPct: number | null;
    netMarginPct: number | null;
    expenseRatioPct: number | null;
    revenueGrowthPct: number | null;
    expenseGrowthPct: number | null;
    averageOrderValue: number | null;
    orderCount: number;
    inventoryTurnover: number | null;
    totalInventoryValue: number | null;
  };
  healthScore: {
    overall: number;
    financialHealth: number;
    revenuePerformance: number;
    profitability: number;
    costEfficiency: number;
    riskIndicator: 'Low' | 'Moderate' | 'Elevated' | 'Critical';
    growthIndicator: 'Strong' | 'Moderate' | 'Limited' | 'Needs Attention';
    strengths: string[];
    weaknesses: string[];
    priorityAreas: string[];
    summary: string;
    methodologyNote: string;
  };
  monthlySeries: MonthlyPeriodSummary[];
  expenseBreakdown: Array<{
    category: string;
    amount: number;
    sharePct: number;
    recentChangePct: number | null;
  }>;
  products: ProductAnalytics[];
  customers: {
    hasData: boolean;
    totalCustomers: number;
    repeatCustomers: number;
    repeatRatePct: number | null;
    retentionRatePct: number | null;
    averagePurchaseFrequency: number | null;
    averageOrderValue: number | null;
    estimatedClv: number | null;
    clvAssumptions: string;
    segments: Array<{ segment: string; count: number; revenue: number; sharePct: number }>;
    topCustomers: Array<{ customerId: string; name: string; orders: number; totalSpent: number; lastDate: string }>;
  };
  marketing: {
    hasData: boolean;
    totalBudget: number;
    totalSpend: number;
    budgetUtilizationPct: number | null;
    totalAttributedRevenue: number;
    attributedCampaignCount: number;
    unattributedCampaignCount: number;
    verifiedRoiPct: number | null;
    totalNewCustomers: number;
    cac: number | null;
    campaigns: Array<{
      id: string;
      name: string;
      channel: string;
      startDate: string;
      endDate: string;
      budget: number;
      expenditure: number;
      budgetUtilizationPct: number | null;
      attributedRevenue: number | null;
      roiPct: number | null;
      cac: number | null;
      leadsGenerated: number | null;
      newCustomers: number | null;
      ordersGenerated: number | null;
      attributionStatus: 'Verified Attribution' | 'Missing Revenue Attribution';
      efficiencyNote: string;
    }>;
  };
  forecasts: {
    revenue: ForecastResult;
    expense: ForecastResult;
    profit: ForecastResult;
  };
  gst: GstSummaryResult;
  insights: StructuredInsight[];
  formulas: FormulaTrace[];
  correlations: Array<{
    pair: string;
    coefficient: number | null;
    interpretation: string;
  }>;
}
