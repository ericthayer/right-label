import { defineStudioElement, RightLabelStudioElement } from '@right-label/studio';
import { PanelController } from './panel-controller.js';

defineStudioElement();

function start(): void {
  const studio = document.querySelector(RightLabelStudioElement.tagName);
  const status = document.getElementById('status');
  const enableButton = document.getElementById('enable-site');
  const exportButton = document.getElementById('export-theme');
  const autoApply = document.getElementById('auto-apply');
  if (
    !(studio instanceof RightLabelStudioElement) ||
    status === null ||
    !(enableButton instanceof HTMLButtonElement) ||
    !(exportButton instanceof HTMLButtonElement) ||
    !(autoApply instanceof HTMLInputElement)
  ) {
    throw new Error('sidepanel.html is missing a required element');
  }
  const controller = new PanelController({ studio, status, enableButton, exportButton, autoApply });
  void controller.start();
}

start();
