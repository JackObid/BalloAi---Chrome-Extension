function setupContextMenu() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'summarize-text',
      title: 'Summarize and Take Notes',
      contexts: ['selection']
    });
  });
}

// Handle context menu clicks
chrome.contextMenus.onClicked.addListener((data, tab) => {
  if (data.menuItemId !== 'summarize-text' || !data.selectionText || !tab?.id) {
    return;
  }

  const selectedText = data.selectionText.trim();
  if (!selectedText) return;

  chrome.storage.local.set({
    lastTextToSummarize: selectedText,
    lastHighlightedNote: selectedText
  }, () => {
    chrome.sidePanel.open({ tabId: tab.id }).catch?.(() => {});
  });
});

chrome.runtime.onInstalled.addListener(() => {
  setupContextMenu();
});

chrome.runtime.onStartup.addListener(() => {
  setupContextMenu();
});
