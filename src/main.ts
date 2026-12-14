import { createApp } from 'vue';
import App from './App.vue';
import ConsultationApp from './consultation/ConsultationApp.vue';
import { consultation } from './consultation/declaration';
import './styles.css';

// Page de consultation (déclarée par le site) : les photos d'un partage, sans modification ; sinon l'outil
if (consultation) {
    createApp(ConsultationApp, { relay: consultation.relay }).mount('#app');
} else {
    createApp(App).mount('#app');
}
