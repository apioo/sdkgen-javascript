/*
 * SDKgen is a powerful code generator to automatically build client SDKs for your REST API.
 * For the current version and information visit <https://sdkgen.app>
 *
 * Copyright (c) Christoph Kappestein <christoph.kappestein@gmail.com>
 *
 * For the full copyright and license information, please view the LICENSE
 * file that was distributed with this source code.
 */

export interface AuthenticatorInterface {

    handle(headers: Record<string, string>): Promise<Record<string, string>>;

    /**
     * Optional, only needed if the credentials are transported through query parameters
     */
    handleParams?(params: Record<string, string>): Record<string, string>;

}
