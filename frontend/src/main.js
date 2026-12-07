import './styles.css';
import { AppController } from './controllers/appController.js';
import { TimerController } from './controllers/timerController.js';
import { AppModel } from './models/appModel.js';
import { AppView } from './views/appView.js';

const rootElement = document.querySelector('#app');
const model = new AppModel();
const view = new AppView(rootElement);
let controller;

const timerController = new TimerController(model, view, {
  onError: (error, context) => controller?.showUserError(error, context)
});

controller = new AppController(model, view, timerController);
controller.init();
