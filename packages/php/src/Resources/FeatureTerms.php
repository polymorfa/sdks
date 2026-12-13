<?php

declare(strict_types=1);

namespace Polymorfa\Resources;

use Polymorfa\{ApiResponse,FeatureTermsModels,HttpTransport,RequestOptions};

/**
 * Terms that some features require before they can be turned on.
 *
 * @phpstan-import-type Scope from FeatureTermsModels
 * @phpstan-import-type Terms from FeatureTermsModels
 * @phpstan-import-type Acceptance from FeatureTermsModels
 * @phpstan-import-type ListParams from FeatureTermsModels
 * @phpstan-import-type AcceptInput from FeatureTermsModels
 */
final class FeatureTerms extends PlatformResource
{
    public function __construct(HttpTransport $transport)
    {
        parent::__construct($transport, '/platform/feature-terms');
    }
    /** Lists the terms for the team, or for another scope.
     * @param ListParams $params
     * @return ApiResponse<array{items:list<Terms>}> */
    public function list(array $params = [], ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<array{items:list<Terms>}> */
        return $this->unwrapped('GET', $this->prefix, query:$params, options:$options);
    }
    /** Records acceptance. Send the version, digest and locale that `list` returned. This does not turn the feature on.
     * @param AcceptInput $input
     * @return ApiResponse<Acceptance> */
    public function accept(string $key, array $input, ?RequestOptions $options = null): ApiResponse
    {
        /** @var ApiResponse<Acceptance> */
        return $this->unwrapped('POST', $this->prefix.'/'.self::segment($key).'/accept', $input, options:$options);
    }
    /** Records a withdrawal. The data is null when nothing was accepted.
     * @param array{scope:Scope} $input
     * @return ApiResponse<Acceptance|null> */
    public function withdraw(string $key, array $input, ?RequestOptions $options = null): ApiResponse
    {
        $response = $this->request('POST', $this->prefix.'/'.self::segment($key).'/withdraw', $input, options:$options);
        /** @var Acceptance|null $acceptance */ $acceptance = $response->data['data'] ?? null;
        return new ApiResponse($acceptance, $response->metadata);
    }
}
