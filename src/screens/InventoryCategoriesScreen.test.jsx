import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import App from '../App.jsx';
import InventoryCategoriesScreen from './InventoryCategoriesScreen.jsx';
import { chooseOption, t } from './test-helpers.jsx';

const categories = [
  { code: 'A', label: 'First', aliases: [], deleted: false },
  { code: 'B', label: 'Sold out', aliases: [], deleted: false },
  { code: 'C', label: 'No cards', aliases: [], deleted: false },
  { code: 'D', label: 'Deleted', aliases: [], deleted: true },
];
const dashboard = {
  total: 14, available: 9, sold: 5, soldToday: 0,
  categories: [
    { category: 'A', available: 4, sold: 1 },
    { category: 'B', available: 0, sold: 4 },
    { category: 'D', available: 5, sold: 0 },
  ],
};

afterEach(() => {
  delete window.cardApp;
  vi.restoreAllMocks();
});

it('lists only active categories with available cards and updates when counts change', () => {
  const { rerender } = render(<InventoryCategoriesScreen
    t={t}
    categories={categories}
    dashboard={dashboard}
    loading={false}
    dashboardLoaded
    view="list"
  />);
  const table = screen.getByRole('table');
  const rows = within(table).getAllByRole('row').slice(1);
  expect(rows.map((row) => within(row).getAllByRole('cell').map((cell) => cell.textContent))).toEqual([
    ['1', 'First', '4'],
  ]);
  expect(within(table).queryByText('Sold out')).toBeNull();
  expect(within(table).queryByText('No cards')).toBeNull();
  expect(within(table).queryByText('Deleted')).toBeNull();
  rerender(<InventoryCategoriesScreen
    t={t}
    categories={[{ ...categories[0], label: 'Renamed' }]}
    dashboard={{ ...dashboard, categories: [{ category: 'A', available: 2, sold: 3 }] }}
    loading={false}
    dashboardLoaded
    view="list"
  />);
  expect(within(screen.getByText('Renamed').closest('tr')).getAllByRole('cell')[2].textContent).toBe('2');
  rerender(<InventoryCategoriesScreen
    t={t}
    categories={categories}
    dashboard={{ ...dashboard, categories: [{ category: 'A', available: 0 }] }}
    loading={false}
    dashboardLoaded
    view="list"
  />);
  expect(screen.getByText(t.noAvailableCategories)).toBeTruthy();
  rerender(<InventoryCategoriesScreen
    t={t}
    categories={categories}
    dashboard={{ ...dashboard, categories: [{ category: 'A', available: 0 }] }}
    loading={false}
    dashboardLoaded
    view="grid"
  />);
  expect(screen.getByText(t.noAvailableCategories)).toBeTruthy();
});

it('opens from the sidebar, refreshes categories, and retries failed counts', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  window.cardApp = {
    listCategories: vi.fn().mockResolvedValueOnce([categories[0]]).mockResolvedValue(categories),
    getDashboard: vi.fn().mockRejectedValueOnce(new Error('Database unavailable')).mockResolvedValue(dashboard),
    listCards: vi.fn().mockResolvedValue({ cards: [], total: 0 }),
    listSales: vi.fn().mockResolvedValue([]),
    getVersion: vi.fn().mockResolvedValue('1.0.0'),
  };
  render(<App initialLanguage="en" />);
  fireEvent.click(await screen.findByRole('button', { name: t.navInventoryCategories }));
  expect(await screen.findByText(t.inventoryCountsUnavailable)).toBeTruthy();
  expect(screen.queryByRole('table')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: t.retry }));
  expect(await screen.findByText('First')).toBeTruthy();
  expect(within(screen.getByText('First').closest('tr')).getAllByRole('cell')[2].textContent).toBe('4');
  expect(screen.queryByText('No cards')).toBeNull();
  expect(screen.queryByText('Deleted')).toBeNull();
  expect(window.cardApp.listCategories).toHaveBeenCalledTimes(2);
});

it('switches views, hides empty categories, and opens available cards', async () => {
  window.cardApp = {
    listCategories: vi.fn().mockResolvedValue(categories),
    listCompanies: vi.fn().mockResolvedValue([]),
    getDashboard: vi.fn().mockResolvedValue(dashboard),
    listCards: vi.fn().mockResolvedValue({ cards: [], total: 0 }),
    listSales: vi.fn().mockResolvedValue([]),
    getVersion: vi.fn().mockResolvedValue('1.0.0'),
  };
  render(<App initialLanguage="en" />);
  fireEvent.click(await screen.findByRole('button', { name: t.navInventory }));
  fireEvent.change(screen.getByPlaceholderText(t.searchCard), { target: { value: 'old search' } });
  chooseOption(screen.getByLabelText(t.status), t.sold);
  fireEvent.click(screen.getByRole('button', { name: t.navInventoryCategories }));
  fireEvent.click(await screen.findByRole('button', { name: t.folderView }));
  expect(screen.getByRole('button', { name: t.folderView }).getAttribute('aria-pressed')).toBe('true');
  expect(screen.queryByRole('button', { name: t.openInventoryCategory('No cards') })).toBeNull();
  expect(screen.queryByRole('button', { name: t.openInventoryCategory('Sold out') })).toBeNull();
  const availableFolder = screen.getByRole('button', { name: t.openInventoryCategory('First') });
  expect(within(availableFolder).getByText(t.bulkSaleAvailable(4))).toBeTruthy();
  fireEvent.click(availableFolder);
  await waitFor(() => expect(window.cardApp.listCards).toHaveBeenLastCalledWith(expect.objectContaining({
    query: '', status: 'available', category: 'A', offset: 0,
  })));
  expect(screen.getByLabelText(t.category).value).toBe('First');
  expect(screen.getByLabelText(t.status).value).toBe(t.available);
  fireEvent.click(screen.getByRole('button', { name: t.navInventoryCategories }));
  expect((await screen.findByRole('button', { name: t.folderView })).getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(screen.getByRole('button', { name: t.listView }));
  fireEvent.click(await screen.findByRole('button', { name: t.openInventoryCategory('First') }));
  await waitFor(() => expect(window.cardApp.listCards).toHaveBeenLastCalledWith(expect.objectContaining({
    query: '', status: 'available', category: 'A', offset: 0,
  })));
});
