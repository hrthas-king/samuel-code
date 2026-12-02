import { makeSecretProviderDefinitionRegistry } from "@samuel/secret-provider-core/shared/definition";
import * as OnePassword from "@samuel/secret-provider-onepassword/shared/definition";

export const builtInSecretProviderDefinitions = makeSecretProviderDefinitionRegistry([
  OnePassword.definition,
]);
