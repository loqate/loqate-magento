<?php

namespace Loqate\ApiIntegration\Test\Unit\Block\Adminhtml\System\Config;

use Composer\InstalledVersions;
use Loqate\ApiIntegration\Block\Adminhtml\System\Config\Version;
use Magento\Config\Block\System\Config\Form\Field;
use Magento\Framework\Data\Form\Element\Text;
use Magento\Framework\Escaper;
use Magento\Framework\Module\ModuleListInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use ReflectionClass;
use ReflectionProperty;

class VersionTest extends TestCase
{
    private array $composerState = [];

    protected function setUp(): void
    {
        if (!class_exists(Field::class)) {
            $this->markTestSkipped('Rendering this field requires the Magento framework.');
        }

        $this->composerState = (new ReflectionClass(InstalledVersions::class))->getStaticProperties();
    }

    protected function tearDown(): void
    {
        foreach ($this->composerState as $name => $value) {
            (new ReflectionProperty(InstalledVersions::class, $name))->setValue(null, $value);
        }
        parent::tearDown();
    }

    #[DataProvider('versionProvider')]
    public function testRendersInstalledPackageVersion(array $packages, bool $hasModuleMetadata, string $expected): void
    {
        // reload() also merges registered vendor directories unless discovery is disabled.
        (new ReflectionProperty(InstalledVersions::class, 'canGetVendors'))->setValue(null, false);
        InstalledVersions::reload(['root' => [], 'versions' => $packages]);

        $this->assertStringContainsString(
            'Loqate Integration Version: ' . $expected . '</strong>',
            $this->renderVersion($hasModuleMetadata)
        );
    }

    public function testRendersRealInstalledPackageVersion(): void
    {
        foreach (['gbg-loqate/loqate-integration', 'lqt/loqate-integration'] as $packageName) {
            if (InstalledVersions::isInstalled($packageName)) {
                $version = InstalledVersions::getPrettyVersion($packageName);
                if ($version !== null && $version !== '') {
                    $this->assertStringContainsString(
                        'Loqate Integration Version: ' . (new Escaper())->escapeHtml($version) . '</strong>',
                        $this->renderVersion(true)
                    );
                    return;
                }
            }
        }

        $this->markTestSkipped('No installed integration package metadata is available.');
    }

    private function renderVersion(bool $hasModuleMetadata): string
    {
        $module = simplexml_load_file(dirname(__DIR__, 6) . '/etc/module.xml')->module;
        $moduleInfo = $hasModuleMetadata ? [
            'name' => (string)$module['name'],
            'setup_version' => (string)$module['setup_version'],
        ] : null;
        $moduleList = $this->createMock(ModuleListInterface::class);
        $moduleList->expects($this->once())->method('getOne')
            ->with('Loqate_ApiIntegration')->willReturn($moduleInfo);

        $block = (new ReflectionClass(Version::class))->newInstanceWithoutConstructor();
        (new ReflectionProperty(Version::class, 'moduleList'))->setValue($block, $moduleList);
        (new ReflectionProperty(Field::class, '_escaper'))->setValue($block, new Escaper());
        $element = $this->getMockBuilder(Text::class)->disableOriginalConstructor()
            ->onlyMethods(['getHtmlId'])->getMock();
        $element->expects($this->atLeastOnce())->method('getHtmlId')->willReturn('version');

        return $block->render($element);
    }

    public static function versionProvider(): array
    {
        return [
            'current package' => [['gbg-loqate/loqate-integration' => ['pretty_version' => '2.3.2']], true, '2.3.2'],
            'legacy package' => [['lqt/loqate-integration' => ['pretty_version' => '2.3.2']], true, '2.3.2'],
            'non-Composer installation' => [[], true, '2.0.14'],
            'missing module metadata' => [[], false, 'Unknown'],
            'replacement without version' => [
                ['gbg-loqate/loqate-integration' => ['replaced' => ['*']]], true, '2.0.14'
            ],
            'escaped version' => [
                ['gbg-loqate/loqate-integration' => ['pretty_version' => 'dev-<test>']], true, 'dev-&lt;test&gt;'
            ],
        ];
    }
}
