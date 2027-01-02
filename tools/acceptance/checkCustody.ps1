# Read-only. The maintenance host supplies pinned SIDs and a private boundary.
# A protected parent is necessary: DeleteChild on it can defeat a file ACL.
$ErrorActionPreference = 'Stop'
try {
    $policy = [Console]::In.ReadToEnd() | ConvertFrom-Json
    $root = $policy.root
    $system = 'S-1-5-18'
    $ownerRights = 'S-1-3-4'
    $identities = @($policy.owner, $policy.issuer, $policy.operator, $policy.runtime)
    if (($identities | Sort-Object -Unique).Count -ne 4) { throw 'roles' }
    foreach ($sid in $identities) {
        if ($sid -notmatch '^S-1-5-21-(\d+-){3}\d+$') { throw 'identity' }
    }

    function Test-QmsBoundary($Path, $Zone, $File) {
        $item = Get-Item -LiteralPath $Path -Force
        if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -or ($item.PSIsContainer -eq $File)) { throw 'type' }
        $acl = if ($File) { [IO.File]::GetAccessControl($Path) } else { [IO.Directory]::GetAccessControl($Path) }
        $sidType = [Security.Principal.SecurityIdentifier]
        $owners = @($policy.owner)
        if ($File) { $owners += $(if ($Zone -eq 'ledger') { $policy.operator } else { $policy.issuer }) }
        if ($acl.GetOwner($sidType).Value -notin $owners -or $acl.AreAccessRulesProtected -eq $File) { throw 'owner' }
        $rights = @{}
        $rights[$system] = 'FullControl'
        $rights[$policy.owner] = 'FullControl'
        $rights[$ownerRights] = 'ReadPermissions'
        if ($Zone -eq 'keys') {
            # Inspect the descriptor of the fixed file without list or data access.
            $rights[$policy.runtime] = 'ReadPermissions,ReadAttributes'
            $rights[$policy.operator] = 'ReadPermissions,ReadAttributes'
        } else {
            $rights[$policy.runtime] = 'ReadAndExecute'
            $rights[$policy.operator] = 'ReadAndExecute'
        }
        if ($Zone -ne 'ledger') { $rights[$policy.issuer] = 'ReadAndExecute' }
        if ($Zone -eq 'records') { $rights[$policy.issuer] = 'Modify' }
        if ($Zone -eq 'ledger') { $rights[$policy.operator] = 'Modify' }
        $flags = if ($File) { 'None' } else { 'ContainerInherit,ObjectInherit' }
        foreach ($ace in $acl.GetAccessRules($true,$true,$sidType)) {
            $sid = $ace.IdentityReference.Value
            if (!$rights.ContainsKey($sid) -or $ace.IsInherited -ne $File) { throw 'unexpected rule' }
            $expected = [Security.AccessControl.FileSystemAccessRule]::new(
                $ace.IdentityReference, $rights[$sid], $flags, 'None', 'Allow')
            if ($ace.AccessControlType -ne $expected.AccessControlType -or
                $ace.FileSystemRights -ne $expected.FileSystemRights -or
                $ace.InheritanceFlags -ne $expected.InheritanceFlags -or
                $ace.PropagationFlags -ne $expected.PropagationFlags) { throw 'access' }
            $rights.Remove($sid)
        }
        if ($rights.Count) { throw 'missing rule' }
    }

    Test-QmsBoundary (Split-Path -Parent $root) 'parent' $false
    Test-QmsBoundary $root 'root' $false
    foreach ($zone in 'keys','records','ledger') {
        $path = Join-Path $root $zone
        Test-QmsBoundary $path $zone $false
        if ($zone -eq 'keys') {
            Test-QmsBoundary (Join-Path $path 'private.bin') $zone $true
            continue
        }
        foreach ($child in (Get-ChildItem -LiteralPath $path -Force)) {
            Test-QmsBoundary $child.FullName $zone $true
        }
    }
    [Console]::Out.Write('verified')
} catch {
    [Console]::Error.Write('custody denied at check '+$_.InvocationInfo.ScriptLineNumber+' '+$_.Exception.GetType().Name)
    exit 1
}
