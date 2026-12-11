Describe 'Native journey verification' {
    BeforeAll {
        $repo = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
        $script:journey = Join-Path $repo 'scripts/Test-NativeJourney.ps1'
        $script:head = '0123456789abcdef0123456789abcdef01234567'
        function git { throw 'Unmocked Git is forbidden in native orchestration tests.' }
        function Invoke-MaestroDouble {
            $probe = $global:PqNativeJourneyProbe
            $probe.Arguments = @($args)
            $probe.Report = $args[5]
            switch ($probe.Scenario) {
                'nonzero' { $global:LASTEXITCODE = 5; return }
                'missing' {}
                'malformed' { Set-Content -LiteralPath $probe.Report -Value '<testsuites>' }
                'skipped' { Set-Content -LiteralPath $probe.Report -Value '<testsuite><testcase><skipped /></testcase></testsuite>' }
                'multiple' { Set-Content -LiteralPath $probe.Report -Value '<testsuite><testcase /><testcase /></testsuite>' }
                default { Set-Content -LiteralPath $probe.Report -Value '<testsuite><testcase name="quest" /></testsuite>' }
            }
            $global:LASTEXITCODE = 0
        }
    }

    BeforeEach {
        $script:originalProbe = $global:PqNativeJourneyProbe
        $global:PqNativeJourneyProbe = @{
            Head = $script:head; Scenario = 'success'; Report = ''; Arguments = @()
        }
        Mock git {
            $probe = $global:PqNativeJourneyProbe
            switch ($args[2]) {
                'rev-parse' { $global:LASTEXITCODE = 0; $probe.Head }
                'status' { $global:LASTEXITCODE = [int]($probe.Scenario -eq 'git-status') }
                default { throw 'Unexpected Git call.' }
            }
        }
        Mock Get-Command {
            if ($global:PqNativeJourneyProbe.Scenario -ne 'no-maestro') {
                @{ Source = 'Invoke-MaestroDouble' }
            }
        } -ParameterFilter { $Name -eq 'maestro' }
        Mock Write-Output {} -ParameterFilter { $InputObject -like 'Native verification evidence:*' }
    }

    AfterEach {
        $report = $global:PqNativeJourneyProbe.Report
        if ($report) {
            $directory = Split-Path $report -Parent
            if ((Split-Path $directory -Leaf) -cmatch '^[0-9a-f]{32}$') {
                Remove-Item -LiteralPath $directory -Recurse -Force
            }
        }
        $global:PqNativeJourneyProbe = $script:originalProbe
    }

    It 'records one passing result, preserves ledger status and passes the exact device and flow' {
        & $script:journey -DeviceId 'emulator-5554' -BuildCommit $script:head -DisposableFixture

        $probe = $global:PqNativeJourneyProbe
        $probe.Arguments[0] | Should -BeExactly '--device=emulator-5554'
        $probe.Arguments[2..4] -join ' ' | Should -BeExactly '--format junit --output'
        $probe.Arguments[-1] | Should -Match 'apps[/\\]mobile[/\\]\.maestro[/\\]quest-slice\.yaml$'
        $summary = Get-Content -LiteralPath (Join-Path (Split-Path $probe.Report -Parent) 'run.json') -Raw | ConvertFrom-Json
        $summary.result | Should -BeExactly 'passed'
        $summary.checkoutCommit | Should -BeExactly $script:head
        $summary.reportedBuildCommit | Should -BeExactly $script:head
        $summary.exitCode | Should -Be 0
        $summary.ledgerCheck | Should -BeExactly 'manual'
        $summary.liveProviderResult | Should -BeExactly 'not-run'
    }

    It 'keeps failed evidence for <Scenario>' -ForEach @(
        @{ Scenario = 'nonzero'; Message = '*Maestro exited 5*'; Exit = 5 }
        @{ Scenario = 'missing'; Message = '*expected JUnit report*'; Exit = 0 }
        @{ Scenario = 'malformed'; Message = '*'; Exit = 0 }
        @{ Scenario = 'skipped'; Message = '*one successful quest scenario*'; Exit = 0 }
        @{ Scenario = 'multiple'; Message = '*one successful quest scenario*'; Exit = 0 }
    ) {
        $global:PqNativeJourneyProbe.Scenario = $Scenario
        { & $script:journey -DeviceId 'emulator-5554' -BuildCommit $script:head -DisposableFixture } | Should -Throw $Message
        $report = $global:PqNativeJourneyProbe.Report
        $summary = Get-Content -LiteralPath (Join-Path (Split-Path $report -Parent) 'run.json') -Raw | ConvertFrom-Json
        $summary.result | Should -BeExactly 'failed'
        $summary.exitCode | Should -Be $Exit
    }

    It 'does not launch Maestro when the checkout revision does not match' {
        $global:PqNativeJourneyProbe.Head = 'abcdef0123456789abcdef0123456789abcdef01'
        { & $script:journey -DeviceId 'emulator-5554' -BuildCommit $script:head -DisposableFixture } | Should -Throw '*build commits must match*'
        $global:PqNativeJourneyProbe.Arguments.Count | Should -Be 0
    }

    It 'does not launch Maestro without explicit disposable fixture selection' {
        { & $script:journey -DeviceId 'emulator-5554' -BuildCommit $script:head -DisposableFixture:$false } | Should -Throw '*isolated, seeded account*'
        Should -Invoke git -Times 0 -Exactly
        $global:PqNativeJourneyProbe.Arguments.Count | Should -Be 0
    }

    It 'fails before invoking Maestro when Git status fails' {
        $global:PqNativeJourneyProbe.Scenario = 'git-status'
        { & $script:journey -DeviceId 'emulator-5554' -BuildCommit $script:head -DisposableFixture } | Should -Throw '*Cannot identify working-tree changes*'
        $global:PqNativeJourneyProbe.Arguments.Count | Should -Be 0
    }

    It 'reports that Maestro is missing rather than starting another fixture' {
        $global:PqNativeJourneyProbe.Scenario = 'no-maestro'
        { & $script:journey -DeviceId 'emulator-5554' -BuildCommit $script:head -DisposableFixture } | Should -Throw '*Maestro is required*'
        $global:PqNativeJourneyProbe.Arguments.Count | Should -Be 0
    }
}
