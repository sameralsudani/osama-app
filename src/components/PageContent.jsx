import { FiX } from 'react-icons/fi';
import BulkReturnScreen from '../screens/BulkReturnScreen.jsx';
import BulkSaleScreen from '../screens/BulkSaleScreen.jsx';
import CategoriesScreen from '../screens/CategoriesScreen.jsx';
import CompaniesScreen from '../screens/CompaniesScreen.jsx';
import DashboardScreen from '../screens/DashboardScreen.jsx';
import DataManagementScreen from '../screens/DataManagementScreen.jsx';
import ImportScreen from '../screens/ImportScreen.jsx';
import InventoryCategoriesScreen from '../screens/InventoryCategoriesScreen.jsx';
import InventoryScreen from '../screens/InventoryScreen.jsx';
import OrdersScreen from '../screens/OrdersScreen.jsx';
import ReportsScreen from '../screens/ReportsScreen.jsx';
import SalesScreen from '../screens/SalesScreen.jsx';
import SuppliersScreen from '../screens/SuppliersScreen.jsx';

const screens = {
  home: DashboardScreen,
  dataManagement: DataManagementScreen,
  inventory: InventoryScreen,
  inventoryCategories: InventoryCategoriesScreen,
  categories: CategoriesScreen,
  companies: CompaniesScreen,
  bulkSale: BulkSaleScreen,
  bulkReturn: BulkReturnScreen,
  import: ImportScreen,
  orders: OrdersScreen,
  suppliers: SuppliersScreen,
  sales: SalesScreen,
  reports: ReportsScreen,
};

export default function PageContent({
  t, language, activePage, isBulkReturn, rangeReturnMode, cardReturnRange, rangeMatches,
  automaticBackup, backupDisabled, onConfigureBackup, notice, selectedSaleRecord,
  onDismissNotice, loading, screenProps,
}) {
  const Screen = screens[activePage];
  return (
    <div className={`page-content${activePage === 'inventory' || isBulkReturn ? ' inventory-page' : ''}${activePage === 'inventory' || (isBulkReturn && (!rangeReturnMode || (cardReturnRange && rangeMatches !== null))) ? ' inventory-list-page' : ''}${activePage === 'orders' ? ' orders-page' : ''}${activePage === 'sales' ? ' sales-page' : ''}`}>
      {automaticBackup && <div className={`notice automatic-backup-notice ${automaticBackup.error || automaticBackup.restartRequired ? 'error' : automaticBackup.directory ? 'success' : 'warning'}`} role="status">
        <span>{automaticBackup.restartRequired ? t.backupRestart
          : automaticBackup.error ? t.automaticBackupFailed(automaticBackup.error)
          : automaticBackup.running ? t.automaticBackupRunning
          : automaticBackup.lastBackupAt ? t.automaticBackupLast(automaticBackup.lastBackupPath, new Date(automaticBackup.lastBackupAt).toLocaleString(language === 'ar' ? 'ar' : 'en'))
          : automaticBackup.directory ? t.automaticBackupPending : t.automaticBackupReminder}</span>
        {!automaticBackup.restartRequired && <button type="button" disabled={backupDisabled || automaticBackup.running} onClick={onConfigureBackup}>
          {automaticBackup.directory ? t.automaticBackupChangeFolder : t.automaticBackupChooseFolder}
        </button>}
      </div>}
      {notice && !(activePage === 'sales' && selectedSaleRecord) && <div className={`notice ${notice.type}`} role="status"><span>{notice.text}</span><button onClick={onDismissNotice} aria-label={t.closeNotice}><FiX /></button></div>}
      {loading && <div className="loading-bar" aria-label={t.loading} />}
      {Screen && <Screen
        {...screenProps[activePage]}
      />}
    </div>
  );
}
