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
  assert.equal(localizeError(new Error("Error invoking remote method 'orders:fulfill': Error: Imported card quantity must exactly match the supplier order."), 'ar'), 'يجب أن يطابق عدد البطاقات المستوردة كمية طلب المورد تمامًا.');
  assert.equal(localizeError(new Error('Order import contains invalid or duplicate cards. No cards were imported.'), 'en'), 'Order import contains invalid or duplicate cards. No cards were imported.');
  assert.equal(localizeError(new Error("Error invoking remote method 'suppliers:save': Error: A supplier with this name already exists."), 'ar'), 'يوجد مورد بهذا الاسم بالفعل.');
  assert.equal(localizeError(new Error('This supplier is inactive. Reactivate it before importing cards.'), 'ar'), 'هذا المورد غير نشط. أعد تفعيله قبل استيراد البطاقات.');
  assert.equal(localizeError(new Error("Error invoking remote method 'orders:delete': Error: Cannot delete an order containing cards with sales history."), 'ar'), 'لا يمكن حذف طلب يحتوي على بطاقات لها سجل مبيعات.');
  assert.equal(localizeError(new Error("Error invoking remote method 'orders:delete': Error: Cannot delete an order containing sold cards. Return them first."), 'ar'), 'لا يمكن حذف طلب يحتوي على بطاقات مباعة. أعدها أولًا إلى المخزون.');
  assert.equal(localizeError(new Error("Error invoking remote method 'orders:delete-card': Error: Cannot delete a card with sales history."), 'ar'), 'لا يمكن حذف بطاقة لها سجل مبيعات.');
  assert.equal(localizeError(new Error('Cannot delete the last card in an order. Delete the order instead.'), 'ar'), 'لا يمكن حذف البطاقة الأخيرة في الطلب. احذف الطلب بدلًا من ذلك.');
  assert.equal(localizeError(new Error('A card has an invalid serial, PIN, or expiration date for TXT export.'), 'ar'), 'تحتوي إحدى البطاقات على رقم تسلسلي أو PIN أو تاريخ انتهاء غير صالح لتصدير TXT.');
  assert.equal(localizeError(new Error('Enter a valid serial number (10 or 11 digits).'), 'ar'), 'أدخل رقمًا تسلسليًا صالحًا (10 أو 11 رقمًا).');
  assert.equal(localizeError(new Error('Enter a valid Card ID (CARD-00000001).'), 'ar'), 'أدخل معرّف بطاقة صالحًا بصيغة CARD-00000001.');
});

test('English count labels use singular forms for one item', () => {
  assert.equal(messages.en.selectedCards(1), '1 card selected');
  assert.equal(messages.en.selectedFiles(1), '1 file selected');
  assert.equal(messages.en.saleConfirmation(1), '1 card will move from available inventory to the sales record.');
  assert.equal(messages.en.saleExportSaved(1, 'P-1', 'TXT'), 'Sale recorded for 1 card and TXT saved. Print ID: P-1');
});
