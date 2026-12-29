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
  t, activePage, isBulkReturn, rangeReturnMode, cardReturnRange, rangeMatches,
  notice, selectedSaleRecord,
  onDismissNotice, loading, screenProps,
}) {
  const Screen = screens[activePage];
  return (
    <div className={`page-content${activePage === 'inventory' || isBulkReturn ? ' inventory-page' : ''}${activePage === 'inventory' || (isBulkReturn && (!rangeReturnMode || (cardReturnRange && rangeMatches !== null))) ? ' inventory-list-page' : ''}${activePage === 'orders' ? ' orders-page' : ''}${activePage === 'sales' ? ' sales-page' : ''}`}>
      {notice && !(activePage === 'sales' && selectedSaleRecord) && <div className={`notice ${notice.type}`} role="status"><span>{notice.text}</span><button onClick={onDismissNotice} aria-label={t.closeNotice}><FiX /></button></div>}
      {loading && <div className="loading-bar" aria-label={t.loading} />}
      {Screen && <Screen
        {...screenProps[activePage]}
      />}
    </div>
  );
}
