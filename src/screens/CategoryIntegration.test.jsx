import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import App from '../App.jsx';
import { messages } from '../i18n.js';
import { setCategoryRegistry } from '../utils.js';
import defaultCategories from '../../electron/assets/category-tags.json';
import { chooseOption } from './test-helpers.jsx';

afterEach(() => {
  cleanup();
  delete window.cardApp;
  setCategoryRegistry(Object.entries(defaultCategories).map(([code, label]) => ({ code, label })));
});

it('makes a newly saved category available in the paste import selector', async () => {
  const t = messages.ar;
  let categories = [{ code: 'EV70', label: '70000IQD', aliases: [], deleted: false }];
  window.cardApp = {
    listCategories: vi.fn(async () => categories),
    saveCategory: vi.fn(async ({ code, label }) => {
      categories = [...categories, { code, label, aliases: [], deleted: false }];
      return categories;
    }),
    getDashboard: vi.fn(async () => ({ total: 0, available: 0, sold: 0, soldToday: 0, categories: [] })),
    listCards: vi.fn(async () => ({ total: 0, cards: [] })),
    listSales: vi.fn(async () => []),
    listSuppliers: vi.fn(async () => []),
    listCompanies: vi.fn(async () => []),
    getVersion: vi.fn(async () => '0.1.8'),
  };
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: t.navCategories }));
  fireEvent.click(screen.getByRole('button', { name: t.addCategory }));
  const dialog = screen.getByRole('dialog');
  fireEvent.change(within(dialog).getByLabelText(t.categoryCode), { target: { value: 'EV80' } });
  fireEvent.change(within(dialog).getByLabelText(t.categoryName), { target: { value: '80000IQD' } });
  fireEvent.click(within(dialog).getByRole('button', { name: t.saveCategory }));
  await screen.findByText('80000IQD');
  fireEvent.click(screen.getByRole('button', { name: t.navImport }));
  const selector = await screen.findByLabelText(t.category);
  chooseOption(selector, '80000IQD');
  expect(selector.value).toBe('80000IQD');
});

it('shows an edited name on existing inventory, orders, sales, and import choices', async () => {
  const t = messages.ar;
  let categories = [{ code: 'EV70', label: '70000IQD', aliases: [], deleted: false }];
  const card = { id: 1, cardId: 'CARD-00000001', serial: '12345678901', pin: '01234567890123', category: 'EV70', status: 'available' };
  window.cardApp = {
    listCategories: vi.fn(async () => categories),
    saveCategory: vi.fn(async ({ code, label }) => {
      categories = categories.map((item) => item.code === code ? { ...item, label, aliases: [item.label] } : item);
      return categories;
    }),
    getDashboard: vi.fn().mockResolvedValue({ total: 1, available: 1, sold: 0, soldToday: 0, categories: [{ category: 'EV70', available: 1, sold: 0 }] }),
    listCards: vi.fn().mockResolvedValue({ total: 1, cards: [card] }),
    listSales: vi.fn().mockResolvedValue([{ id: 1, fileNumber: 'P-20261201-00001', company: 'Buyer', saleDate: '2026-12-01', count: 1, categories: ['EV70'] }]),
    listOrders: vi.fn().mockResolvedValue([{ id: 1, orderNumber: 'O-00000001', category: 'EV70', quantity: 1, company: 'Supplier', orderDate: '2026-12-01', status: 'completed', batch: 'B1' }]),
    listSuppliers: vi.fn().mockResolvedValue([]),
    listCompanies: vi.fn().mockResolvedValue([]),
    getVersion: vi.fn().mockResolvedValue('0.1.8'),
  };
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: t.navCategories }));
  fireEvent.click(screen.getByRole('button', { name: t.editCategory }));
  const dialog = screen.getByRole('dialog');
  expect(within(dialog).getByLabelText(t.categoryCode).disabled).toBe(true);
  fireEvent.change(within(dialog).getByLabelText(t.categoryName), { target: { value: 'Renamed 70' } });
  fireEvent.click(within(dialog).getByRole('button', { name: t.saveCategory }));
  await screen.findByText(t.categorySaved);
  fireEvent.click(screen.getByRole('button', { name: t.navHome }));
  expect(await screen.findByText('Renamed 70')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: t.navInventory }));
  expect(within(screen.getByText('CARD-00000001').closest('tr')).getByText('Renamed 70')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: t.navOrders }));
  expect(within((await screen.findByText('O-00000001')).closest('tr')).getByText('Renamed 70')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: t.navSales }));
  expect(within(screen.getByText('P-20261201-00001').closest('tr')).getByText('Renamed 70')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: t.navImport }));
  const selector = await screen.findByLabelText(t.category);
  chooseOption(selector, 'Renamed 70');
  expect(selector.value).toBe('Renamed 70');
});

it('blocks imports when categories cannot be loaded and allows retry', async () => {
  const t = messages.ar;
  const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  window.cardApp = {
    listCategories: vi.fn().mockRejectedValueOnce(new Error('Database unavailable'))
      .mockResolvedValue([{ code: 'EV70', label: '70000IQD', aliases: [], deleted: false }]),
    getDashboard: vi.fn().mockResolvedValue({ categories: [] }),
    listCards: vi.fn().mockResolvedValue({ total: 0, cards: [] }),
    listSales: vi.fn().mockResolvedValue([]),
    getVersion: vi.fn().mockResolvedValue('0.1.8'),
  };
  try {
    render(<App />);
    expect((await screen.findByRole('alert')).textContent).toContain('Database unavailable');
    expect(screen.queryByRole('button', { name: t.navImport })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: t.retry }));
    expect(await screen.findByRole('button', { name: t.navImport })).toBeTruthy();
  } finally {
    consoleError.mockRestore();
  }
});

it('removes a category from the list while keeping it available for imports and restoration', async () => {
  const t = messages.ar;
  let categories = [{ code: 'EV70', label: '70000IQD', aliases: [], deleted: false }];
  window.cardApp = {
    listCategories: vi.fn(async () => categories),
    setCategoryDeleted: vi.fn(async (code, deleted) => {
      categories = categories.map((item) => item.code === code ? { ...item, deleted } : item);
      return categories;
    }),
    getDashboard: vi.fn().mockResolvedValue({ categories: [] }),
    listCards: vi.fn().mockResolvedValue({ total: 0, cards: [] }),
    listSales: vi.fn().mockResolvedValue([]),
    listSuppliers: vi.fn().mockResolvedValue([]),
    listCompanies: vi.fn().mockResolvedValue([]),
    getVersion: vi.fn().mockResolvedValue('0.1.8'),
  };
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: t.navCategories }));
  fireEvent.click(screen.getByRole('button', { name: t.deleteCategory }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: t.deleteCategory }));
  await screen.findByText(t.categoryDeleted);
  expect(screen.queryByText('70000IQD')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: t.navImport }));
  const selector = await screen.findByLabelText(t.category);
  chooseOption(selector, '70000IQD');
  expect(selector.value).toBe('70000IQD');
  fireEvent.click(screen.getByRole('button', { name: t.navCategories }));
  chooseOption(screen.getByLabelText(t.categoryView), t.deletedCategories);
  fireEvent.click(await screen.findByRole('button', { name: t.restoreCategory }));
  await screen.findByText(t.categoryRestored);
  chooseOption(screen.getByLabelText(t.categoryView), t.activeCategories);
  expect(screen.getByText('70000IQD')).toBeTruthy();
});
