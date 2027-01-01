using namespace System.Windows.Automation
param([long]$WindowHandle, [int]$AppPid)

# Started only after the user asks to switch to a running client. The only
# communication back to the caller is the exit code; no names or chat text.
$ErrorActionPreference = 'Stop'

function Test-Focus($window) {
    $el = [AutomationElement]::FocusedElement
    for ($depth = 0; $el -and $depth -lt 32; $depth++) {
        if ($el.Current.ProcessId -ne $AppPid) { return $false }
        if ([Automation]::Compare($el, $window)) { return $true }
        $el = [TreeWalker]::ControlViewWalker.GetParent($el)
    }
    return $false
}

function Get-ChatList($window) {
    # Match standard list descriptors inside UIA. Never fetch row names,
    # text, values, help, previews, or the contents of any list item.
    $known = @(
        foreach ($id in 'SessionList','ChatList','ConversationList','session_list','chat_list','conversation_list') {
            [PropertyCondition]::new([AutomationElement]::AutomationIdProperty, $id, [PropertyConditionFlags]::IgnoreCase)
        }
        foreach ($label in '会话列表','聊天列表','最近会话','Chats','Conversations','Conversation list') {
            [PropertyCondition]::new([AutomationElement]::NameProperty, $label)
        }
    )
    $filter = [AndCondition]::new(
        [PropertyCondition]::new([AutomationElement]::ControlTypeProperty, [ControlType]::List),
        [OrCondition]::new([Condition[]]$known))
    $lists = $window.FindAll([TreeScope]::Descendants, $filter)
    if ($lists.Count -ne 1) { return }
    $list = $lists[0]
    if ($list.Current.ProcessId -ne $AppPid -or $list.Current.IsOffscreen -or !$list.Current.IsEnabled) { return }
    if ($list.GetCurrentPattern([SelectionPattern]::Pattern).Current.CanSelectMultiple) { return }
    if ($list.GetCurrentPropertyValue([AutomationElement]::IsScrollPatternAvailableProperty) -and
        $list.GetCurrentPattern([ScrollPattern]::Pattern).Current.VerticallyScrollable) { return }
    return $list
}

function Get-UniqueUnread($list) {
    $rows = $list.FindAll([TreeScope]::Children, [Condition]::TrueCondition)
    if ($rows.Count -lt 1 -or $rows.Count -gt 100) { return }
    $candidate = $null
    $position = 0
    foreach ($row in $rows) {
        $position++
        if ($row.Current.ControlType -ne [ControlType]::ListItem -or
            $row.Current.ProcessId -ne $AppPid -or $row.Current.IsOffscreen -or !$row.Current.IsEnabled -or
            $row.GetCurrentPropertyValue([AutomationElement]::IsVirtualizedItemPatternAvailableProperty)) { return }
        # Require a complete ordered set, not just a visible slice of the list.
        if ($row.GetCurrentPropertyValue([AutomationElement]::SizeOfSetProperty, $true) -ne $rows.Count -or
            $row.GetCurrentPropertyValue([AutomationElement]::PositionInSetProperty, $true) -ne $position) { return }
        $status = $row.GetCurrentPropertyValue([AutomationElement]::ItemStatusProperty, $true)
        if ($status -isnot [string]) { return }
        if ($status -match '^(已读|无未读消息|read|0\s*条未读(?:消息)?|0 unread messages)$') { continue }
        if ($candidate -or $status -notmatch '^(未读(?:消息)?|unread|[1-9]\d{0,4}\s*条未读(?:消息)?|[1-9]\d{0,4} unread messages?)$') { return }
        $candidate = $row
    }
    return $candidate
}

function Select-Unread($window) {
    if (!(Test-Focus $window)) { return $false }
    $list = Get-ChatList $window
    if (!$list) { return $false }
    $item = Get-UniqueUnread $list
    if (!$item) { return $false }
    $pattern = $item.GetCurrentPattern([SelectionItemPattern]::Pattern)
    if ($pattern.Current.IsSelected -or ![Automation]::Compare($list, $pattern.Current.SelectionContainer)) { return $false }
    # Recheck after pattern lookup: the user could have changed apps or a
    # second unread item could have appeared while crossing process boundaries.
    $latestList = Get-ChatList $window
    if (!$latestList -or ![Automation]::Compare($list, $latestList)) { return $false }
    $again = Get-UniqueUnread $latestList
    if (!$again -or ![Automation]::Compare($item, $again) -or !(Test-Focus $window)) { return $false }
    $pattern.Select()
    return $pattern.Current.IsSelected
}

try {
    if ($WindowHandle -le 0 -or $AppPid -le 0) { exit 1 }
    if ([Diagnostics.Process]::GetProcessById($AppPid).ProcessName -notin 'WeChat','Weixin','QQ','QQNT') { exit 1 }
    Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
    $window = [AutomationElement]::FromHandle([IntPtr]$WindowHandle)
    if ($window.Current.ProcessId -ne $AppPid) { exit 1 }
    if (Select-Unread $window) { exit 0 }
} catch { }
exit 1
