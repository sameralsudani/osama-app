import test from 'node:test';
import assert from 'node:assert/strict';
import { getNextLanguage, localizeError, messages } from './i18n.js';

test('language selection switches between the supported languages', () => {
  assert.equal(getNextLanguage('ar'), 'en');
  assert.equal(getNextLanguage('en'), 'ar');
});

test('known sale validation errors are localized and unknown errors stay visible', () => {
  const error = new Error('Company name is required.');
  assert.equal(localizeError(error, 'ar'), 'اسم الشركة مطلوب.');
  assert.equal(localizeError(error, 'en'), error.message);
  assert.equal(localizeError(new Error('Database is unavailable.'), 'ar'), 'Database is unavailable.');
  assert.equal(localizeError(new Error("Error invoking remote method 'cards:bulk-sell': Error: Not enough available cards in this category."), 'ar'), 'لا توجد بطاقات متاحة كافية في هذه الفئة.');
});

test('English count labels use singular forms for one item', () => {
  assert.equal(messages.en.selectedCards(1), '1 card selected');
  assert.equal(messages.en.selectedFiles(1), '1 file selected');
  assert.equal(messages.en.saleConfirmation(1), '1 card will move from available inventory to the sales record.');
  assert.equal(messages.en.saleExportSaved(1, 'P-1', 'TXT'), 'Sale recorded for 1 card and TXT saved. File number: P-1');
});
