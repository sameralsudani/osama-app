import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import App from '../App.jsx';
import { messages } from '../i18n.js';
import { cards, categories, chooseOption, dashboard } from './test-helpers.jsx';

afterEach(() => {
  delete window.cardApp;
});

it('adds a buyer and uses its ID in manual and bulk sales', async () => {
  const t = messages.ar;
  let companies = [];
  const card = { ...cards[0], serial: '12345678901', pin: '01234567890123', expiresOn: '2027-01-01' };
  const sale = { id: 1, fileNumber: 'P-20260101-00001', company: 'Buyer', count: 1 };
  window.cardApp = {
    listCategories: vi.fn().mockResolvedValue(categories),
    listCompanies: vi.fn(async () => companies),
    saveCompany: vi.fn(async ({ name }) => {
      companies = [{ id: 7, name, saleCount: 0 }];
      return companies;
    }),
    getDashboard: vi.fn().mockResolvedValue(dashboard),
    listCards: vi.fn().mockResolvedValue({ cards: [card], total: 1 }),
    listSales: vi.fn().mockResolvedValue([]),
    getCardsByIds: vi.fn().mockResolvedValue([card]),
    recordSale: vi.fn().mockResolvedValue(sale),
    recordBulkSale: vi.fn().mockResolvedValue({ sale, cards: [card] }),
    savePdf: vi.fn().mockResolvedValue({ canceled: false }),
    getVersion: vi.fn().mockResolvedValue('1.0.0'),
  };
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: t.navBulkSale }));
  expect(await screen.findByText(t.noCompaniesForSale)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: t.manageCompanies }));
  fireEvent.click(await screen.findByRole('button', { name: t.addCompany }));
  fireEvent.change(screen.getByLabelText(t.companyName), { target: { value: 'Buyer' } });
  fireEvent.change(screen.getByLabelText(t.bulkZipPassword), { target: { value: '123456' } });
  fireEvent.change(screen.getByLabelText(t.bulkZipConfirmPassword), { target: { value: '123456' } });
  fireEvent.click(screen.getByRole('button', { name: t.saveCompany }));
  await screen.findByText(t.companySaved);

  fireEvent.click(screen.getByRole('button', { name: t.navInventory }));
  fireEvent.click(await screen.findByLabelText(t.selectCard(card.cardId)));
  fireEvent.click(screen.getByRole('button', { name: t.recordSale }));
  const dialog = screen.getByLabelText(t.recipientCompany).closest('form');
  await waitFor(() => expect(within(dialog).getByLabelText(t.recipientCompany).disabled).toBe(false));
  expect(within(dialog).getByRole('button', { name: t.confirmSale }).disabled).toBe(true);
  chooseOption(within(dialog).getByLabelText(t.recipientCompany), 'Buyer');
  fireEvent.click(within(dialog).getByRole('button', { name: t.confirmSale }));
  await waitFor(() => expect(window.cardApp.recordSale).toHaveBeenCalledWith(expect.objectContaining({ cardIds: [1], companyId: 7 })));

  fireEvent.click(screen.getByRole('button', { name: t.navBulkSale }));
  chooseOption(await screen.findByLabelText(t.category), '1000IQD');
  fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '1' } });
  chooseOption(screen.getByLabelText(t.recipientCompany), 'Buyer');
  chooseOption(screen.getByLabelText(t.saleExportFormat), 'PDF');
  await waitFor(() => expect(screen.getByRole('button', { name: t.confirmSaleAndExport('PDF') }).disabled).toBe(false));
  fireEvent.click(screen.getByRole('button', { name: t.confirmSaleAndExport('PDF') }));
  await waitFor(() => expect(window.cardApp.recordBulkSale).toHaveBeenCalledWith(expect.objectContaining({ category: 'EV1', quantity: 1, companyId: 7 })));
  await waitFor(() => expect(window.cardApp.savePdf).toHaveBeenCalledWith(expect.objectContaining({ sale: expect.objectContaining({ company: 'Buyer' }) })));
});
