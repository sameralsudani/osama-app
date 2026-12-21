import { useEffect, useRef } from 'react';
import { FiRotateCcw, FiSearch } from 'react-icons/fi';
import CardTable from '../components/CardTable.jsx';
import SearchableSelect from '../components/SearchableSelect.jsx';
import { PageIntro } from '../components/PageHeadings.jsx';
import { getCategoryLabel } from '../utils.js';

export default function BulkReturnScreen({ t, dashboard, cards, loading, savingBulkReturn, state, actions, pagination, renderIdentifier }) {
  const { returnMethod, returnPrintId, returnSingleIdentifier, returnRangeForm, returnFilters,
    rangeReturnMode, cardReturnRange, rangeMatches, returnIds } = state;
  const { setReturnMethod, setReturnSingleIdentifier, setRangeMatches, setReturnFilters, previewReturnRange,
    setReturnPrintId, updateReturnRangeForm, setPendingRangeReturn, setBulkReturnOpen, setReturnIds } = actions;
  const cardArea = useRef(null);
  const showTable = !rangeReturnMode || (cardReturnRange && rangeMatches !== null);
  useEffect(() => {
    const scroll = cardArea.current?.querySelector('.table-scroll');
    if (scroll) scroll.scrollTop = 0;
  }, [returnFilters.offset, returnFilters.pageSize, returnFilters.query, returnFilters.category, returnMethod, cardReturnRange]);
  return (
    <>
      <PageIntro
        title={t.bulkReturnTitle}
        description={t.bulkReturnDescription}
        eyebrow={t.pageEyebrow}
      />
      <section className={`panel inventory-panel${showTable ? ' inventory-list-panel' : ''}`}>
        <div className="form-grid">
          <label>{t.returnMethod}
            <SearchableSelect
              t={t}
              aria-label={t.returnMethod}
              disabled={savingBulkReturn}
              value={returnMethod}
              onChange={(event) => {
              setReturnMethod(event.target.value);
              setReturnSingleIdentifier('');
              setRangeMatches(null);
              setReturnFilters((current) => ({ ...current, range: null, query: '', category: '', offset: 0 }));
            }}
            >
              <option value="selection">{t.selectCardsManually}</option>
              <option value="range">{t.returnByRange}</option>
              <option value="singleSerial">{t.returnBySerial}</option>
              <option value="singleCardId">{t.returnByCardId}</option>
              <option value="printId">{t.returnByPrintId}</option>
            </SearchableSelect>
          </label>
        </div>
        {rangeReturnMode ? (
          <form onSubmit={previewReturnRange}>
            <fieldset className="form-grid bulk-sale-fields" disabled={savingBulkReturn}>
              {returnMethod === 'printId' ? (
                <label>{t.printId}<input required dir="ltr" value={returnPrintId} onChange={(event) => {
                  setReturnPrintId(event.target.value);
                  setRangeMatches(null);
                  setReturnFilters((current) => ({ ...current, range: null, offset: 0 }));
                }} /></label>
              ) : returnMethod === 'singleSerial' || returnMethod === 'singleCardId' ? (
                <label>{returnMethod === 'singleSerial' ? t.serialNumber : t.cardId}
                  <input required dir="ltr" value={returnSingleIdentifier} onChange={(event) => {
                    setReturnSingleIdentifier(event.target.value);
                    setRangeMatches(null);
                    setReturnFilters((current) => ({ ...current, range: null, offset: 0 }));
                  }} />
                </label>
              ) : (<>
                <label>{t.rangeIdentifier}
                  <SearchableSelect
                    t={t}
                    aria-label={t.rangeIdentifier}
                    disabled={savingBulkReturn}
                    value={returnRangeForm.type}
                    onChange={(event) => updateReturnRangeForm({ type: event.target.value, from: '', to: '' })}
                  >
                    <option value="serial">{t.serialNumber}</option><option value="cardId">{t.cardId}</option><option value="printId">{t.printId}</option>
                  </SearchableSelect>
                </label>
                <label>{t.rangeFrom}<input required dir="ltr" value={returnRangeForm.from} onChange={(event) => updateReturnRangeForm({ from: event.target.value })} /></label>
                <label>{t.rangeTo}<input required dir="ltr" value={returnRangeForm.to} onChange={(event) => updateReturnRangeForm({ to: event.target.value })} /></label>
              </>)}
            </fieldset>
            <div className="import-footer">
              <p>{returnMethod === 'printId' ? t.returnPrintIdNote : returnMethod === 'range' ? t.returnRangeNote : t.returnSingleNote}</p>
              <button type="submit" className="button button-outline" disabled={loading || savingBulkReturn || (returnMethod === 'printId' ? !returnPrintId.trim() : returnMethod === 'range' ? !returnRangeForm.from.trim() || !returnRangeForm.to.trim() : !returnSingleIdentifier.trim())}>{returnMethod === 'printId' ? t.previewPrintId : returnMethod === 'range' ? t.previewRange : t.previewSingle}</button>
            </div>
          </form>
        ) : (
          <>
            <div className="filter-row">
              <label className="search-field inventory-search">
                <FiSearch />
                <input disabled={savingBulkReturn} value={returnFilters.query} placeholder={t.searchCard}
                  onChange={(event) => setReturnFilters({ ...returnFilters, query: event.target.value, offset: 0 })} />
              </label>
              <SearchableSelect
                t={t}
                aria-label={t.category}
                disabled={savingBulkReturn}
                value={returnFilters.category}
                onChange={(event) => setReturnFilters({ ...returnFilters, category: event.target.value, offset: 0 })}
              >
                <option value="">{t.allCategories}</option>
                {dashboard.categories.map((item) => <option key={item.category} value={item.category}>{getCategoryLabel(item.category)}</option>)}
              </SearchableSelect>
            </div>
            <div className="selection-bar">
              <strong>{t.selectedCards(returnIds.length)}</strong>
              <button className="button button-primary" disabled={loading || savingBulkReturn || !returnIds.length} onClick={() => { setPendingRangeReturn(null); setBulkReturnOpen(true); }}>
                <FiRotateCcw /> {t.returnSelectedCards}
              </button>
              <button className="text-button" disabled={savingBulkReturn || !returnIds.length} onClick={() => setReturnIds([])}>{t.clearSelection}</button>
            </div>
            <p className="empty-message">{t.bulkReturnSelectionNote}</p>
          </>
        )}
        {rangeReturnMode && cardReturnRange && rangeMatches !== null && (
          <div className="selection-bar">
            <strong>{t.rangeMatchCount(rangeMatches.length)}</strong>
            <button className="button button-primary" disabled={loading || savingBulkReturn || !rangeMatches.length} onClick={() => {
              setPendingRangeReturn({ range: cardReturnRange, matches: rangeMatches });
              setBulkReturnOpen(true);
            }}><FiRotateCcw /> {t.returnAllMatches}</button>
          </div>
        )}
        {!showTable ? (
          <p className="empty-message">{returnMethod === 'printId' ? t.previewPrintIdFirst : returnMethod === 'range' ? t.previewRangeFirst : t.previewSingleFirst}</p>
        ) : (
          <>
            {pagination}
            <div className="inventory-card-area" ref={cardArea}>
              <CardTable
                rows={cards.filter((card) => card.status === 'sold')}
                offset={returnFilters.offset}
                selectable={!rangeReturnMode}
                returnMode
                selection={returnIds}
                setSelection={setReturnIds}
                loading={loading}
                savingBulkReturn={savingBulkReturn}
                renderIdentifier={renderIdentifier}
                t={t}
              />
            </div>
            {pagination}
          </>
        )}
      </section>
    </>
  );
}
