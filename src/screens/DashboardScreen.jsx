import { FiArchive, FiBarChart2, FiCheck, FiFileText, FiShoppingBag } from 'react-icons/fi';
import { getCategoryLabel } from '../utils.js';
import { SectionHeading } from '../components/PageHeadings.jsx';

function StatCard({ label, value, icon, tone }) {
  return <article className="stat-card"><span className={`stat-icon ${tone}`}>{icon}</span><div><span className="stat-label">{label}</span><strong>{Number(value).toLocaleString('en-US')}</strong></div><span className="stat-decoration" /></article>;
}

export default function DashboardScreen({ t, dashboard, sales, onOpenSale }) {
  const availableCategories = dashboard.categories.filter((row) => row.available > 0);
  return (
    <>
      <section className="welcome-panel">
        <div>
          <p className="eyebrow">{t.welcomeEyebrow}</p>
          <h2>{t.welcomeTitle}</h2>
          <p>{t.welcomeDescription}</p>
        </div>
      </section>
      <section className="stats-grid">
        <StatCard
          label={t.totalCards}
          value={dashboard.total}
          icon={<FiArchive />}
          tone="purple"
        />
        <StatCard
          label={t.availableCards}
          value={dashboard.available}
          icon={<FiCheck />}
          tone="green"
        />
        <StatCard
          label={t.soldCards}
          value={dashboard.sold}
          icon={<FiShoppingBag />}
          tone="orange"
        />
        <StatCard
          label={t.salesToday}
          value={dashboard.soldToday}
          icon={<FiBarChart2 />}
          tone="blue"
        />
      </section>
      <section className="content-grid dashboard-grid">
        <div className="panel">
          <SectionHeading
            title={t.inventorySummary}
            subtitle={t.categoryDistribution}
          />
          <div className="table-scroll">
            <table className="data-table compact">
              <thead><tr><th scope="col" aria-label={t.rowNumber}>#</th><th>{t.category}</th><th>{t.available}</th><th>{t.sold}</th><th>{t.total}</th></tr></thead>
              <tbody>
                {availableCategories.map((row, index) => (
                  <tr key={row.category}>
                    <td>{index + 1}</td>
                    <td><span className="category-chip">{getCategoryLabel(row.category)}</span></td>
                    <td>{row.available}</td><td>{row.sold}</td><td className="strong">{row.available + row.sold}</td>
                  </tr>
                ))}
                {!availableCategories.length && <tr><td colSpan="5" className="empty-cell">{dashboard.categories.length ? t.noAvailableCategories : t.importToSee}</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
        <div className="panel">
          <SectionHeading
            title={t.latestSales}
            subtitle={t.recentSaleFiles}
          />
          <div className="recent-sales">
            {sales.slice(0, 5).map((sale) => (
              <button className="recent-sale" key={sale.id} onClick={() => onOpenSale(sale.id)}>
                <span className="recent-sale-icon"><FiFileText /></span>
                <span className="recent-sale-copy"><strong>{sale.company}</strong><small>{sale.fileNumber} · {sale.saleDate}</small></span>
                <span className="recent-count">{sale.count}</span>
              </button>
            ))}
            {!sales.length && <p className="empty-message">{t.noSalesYet}</p>}
          </div>
        </div>
      </section>
    </>
  );
}
