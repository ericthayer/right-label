chrome.runtime.onInstalled.addListener((): void => {
  void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
});
