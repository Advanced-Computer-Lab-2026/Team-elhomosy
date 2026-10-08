// Talks to the Module 6 backend. Adjust the import if api/client.js exports differently.
import api from '../../api/client.js';

export async function fetchTerms() {
  const { data } = await api.get('/catalogue/terms');
  return data.items;
}

export async function createTerm(payload) {
  const { data } = await api.post('/catalogue/terms', payload);
  return data.term;
}

export async function updateTerm(id, payload) {
  const { data } = await api.put(`/catalogue/terms/${id}`, payload);
  return data.term;
}
  export async function fetchCurrentTerm() {
     const { data } = await api.get('/catalogue/terms/current');
     return data;
   }