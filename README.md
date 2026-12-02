# Central Fleet mobile development

The iPhone and Android app is in `central-fleet-mobile/`. Start with its
`START-HERE.txt` and `PROGRESS.txt` for setup, completed work and remaining phases.

```powershell
cd central-fleet-mobile
npm ci
npm start
```






cd /d "D:\indego clients\Central-fleet\mobile-app-plan\central-fleet-mobile"
npm ci
npm start

Leave the API URL unset to use the synthetic demo. See the setup notes before
connecting an isolated local backend. This is development code; device testing,
release builds and store submission remain pending.

Use the `umair` branch of this repository for mobile development. Run Git commands
from this folder or the mobile folder; they now use the same repository.

The backend stays in a separate checkout. `backend-integration/` contains its
mobile source patch and base revision, so those changes can be reviewed and
applied locally without pushing to the production website repository. The
backend checkout, runtime storage, database and credentials are excluded here.

Production database access is strictly read-only. No production writes,
migrations, login tests, uploads or deployments are authorized.


#test