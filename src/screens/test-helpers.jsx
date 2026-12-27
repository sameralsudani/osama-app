import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach } from 'vitest';
import { messages } from '../i18n.js';
import categoryTags from '../../electron/assets/category-tags.json';

afterEach(cleanup);

export const t = messages.en;
export function chooseOption(input, label) {
  fireEvent.focus(input);
  fireEvent.click(screen.getByRole('option', { name: label }));
}
export const categories = Object.entries(categoryTags).map(([code, label]) => ({ code, label, aliases: [], deleted: false }));
export const renderIdentifier = (value) => value || '—';
export const dashboard = {
  total: 3, available: 2, sold: 1, soldToday: 1,
  categories: [{ category: 'EV1', available: 2, sold: 1 }],
};
export const cards = [
  { id: 1, cardId: 'CARD-1', serial: 'SERIAL-1', pin: '12345678', category: 'EV1', batch: 'B1', supplier: 'Supplier A', status: 'available' },
  { id: 2, cardId: 'CARD-2', serial: 'SERIAL-2', pin: '87654321', category: 'EV1', batch: 'B1', supplier: 'Supplier A', status: 'sold', printId: 'PRINT-1', company: 'Buyer A' },
];
export const sales = [
  { id: 1, fileNumber: 'PRINT-1', company: 'Buyer A', companyId: 1, source: '', saleDate: '2025-01-01', count: 2, categories: ['EV1'], cardGroups: [{ category: 'EV1', supplierId: 1, count: 2 }], exportFormat: 'pdf' },
  { id: 2, fileNumber: 'PRINT-2', company: 'Buyer B', companyId: 2, source: '', saleDate: '2025-01-02', count: 3, categories: ['EV1'], cardGroups: [{ category: 'EV1', supplierId: 2, count: 3 }], exportFormat: 'txt' },
];
