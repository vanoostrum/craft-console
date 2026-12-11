# The data layer is pure functions on a reader

The data layer turns sessions and Linear tickets into the levels project, plan, milestone, ticket, and phase. It is pure functions on top of small readers: two for the bucket, one for the sessions and one for the release metrics, and one for Linear. Each reader has a fixture version and a live version, and the setting `CONSOLE_DATA` picks one. So CI and the agents test the data layer with no network access and no secrets.

The fixtures are synthetic, never copied from the bucket or Linear, because the repository is public. They follow the real shapes of `metadata.json` and of the release metrics, which the code records as typed schemas.

The live readers also work with no credentials in the app, because in a Claude cloud session the network proxy adds them for `storage.googleapis.com` and `api.linear.app`.
