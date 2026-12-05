import axios from 'axios';
import { getApiBaseUrl } from '@/lib/publicPath';

/** Public axios instance — no auth headers, no device token. */
const storefrontApi = axios.create({
    baseURL: getApiBaseUrl(),
    headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
    },
});

export default storefrontApi;
