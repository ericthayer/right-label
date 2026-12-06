import { defineStudioElement, RightLabelStudioElement } from '@right-label/studio';
import { PanelController } from './panel-controller.js';

defineStudioElement();

function start(): void {
  const studio = document.querySelector(RightLabelStudioElement.tagName);
  const enableButton = document.getElementById('enable-site');
  const autoApply = document.getElementById('auto-apply');
  if (
    !(studio instanceof RightLabelStudioElement) ||
    !(enableButton instanceof HTMLButtonElement) ||
    !(autoApply instanceof HTMLInputElement)
  ) {
    throw new Error('sidepanel.html is missing a required element');
  }
  const controller = new PanelController({ studio, enableButton, autoApply });
  void controller.start();
}

start();
