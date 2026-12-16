// state.js
var currentUserRole = 'sales', dataStore = [], resaleStore = [], teamsStore = [], activeTab = 'الكل';
var showCommercialOnly = false, showOnlyAvailable = false, buildingOrder = [], buildingOrderStore = [], hiddenBuildingsStore = [], onlineUsers = {}, unreadCount = 0, firstLoad = true;
var searchMode = 'size'; 
var selectedMonthsForReport = []; 
var selectedArchiveYear = "current"; 
var currentActiveReportTeamId = ""; 
var loggedInUserDocId = "";
var currentEditingPropId = "";
var paymentPlansStore = [];
var cashDiscountStore = 5; 
var currentAgentPhone = "01000000000";
var currentAgentWhatsapp = "201000000000";

var companyYearlyTarget = 100000000;
var companyMonthlyTarget = 10000000;
var cancellationsStore = [];
var myChartInstance = null;

var financeTransactionsStore = [];
var financeCategoriesStore = { expenses: ['تسويق وإعلانات', 'رواتب وعمولات أخرى', 'إيجار المقر', 'نثريات', 'بوفيه'], income: ['إيداع رأس مال', 'إيراد إلغاءات', 'أخرى', 'تحصيل قسط'] };
var agentActivityStore = []; 

var rolesStore = [];

window.myPermissions = {
    canAddProp: false, canEditProp: false, canEditPrice: false, canBulkEdit: false, canDeleteProp: false, canManagePlans: false,
    canChangeStatus: false, canCancelStatus: false, canViewResale: false, canAddResale: false, canDeleteResale: false,
    canViewSalesReports: false, canViewCancelReports: false, canManageCollections: false, canManageCommissions: false, canManageExpenses: false,
    canManageTeams: false, canManageUsers: false, canManageRoles: false, canManageRecords: false, canExportFinance: false, canManageFinanceSettings: false,
    canManageContracts: false, canManageMarketing: false, canManageBrokers: false, canManageCS: false, canManageComplaints: false, canViewBrokers: false, canAddBrokers: false, canEditBrokers: false, canDeleteBrokers: false,
    canViewAnalytics: false, canManageCustomers: false, canManageFinance: false, canManageBrokerPortal: false,
    canManageSupport: false, canManageBoardRequests: false, canViewBoardRequests: false,
    isTeamLeader: false
};
