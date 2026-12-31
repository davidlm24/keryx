import { QueryClient } from '@tanstack/react-query';


export const queryClientInstance = new QueryClient({
	defaultOptions: {
		queries: {
			// The data is this computer's (or the church's network): with the
			// default, "online", every list stops being read the moment the Wi-Fi
			// drops, until it comes back.
			networkMode: "always",
			// "always" turns this off by itself; a network screen needs it.
			refetchOnReconnect: true,
			refetchOnWindowFocus: false,
			retry: 1,
		},
		mutations: { networkMode: "always" },
	},
});