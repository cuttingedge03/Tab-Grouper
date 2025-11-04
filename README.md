# Smart Tab Grouper Extension

Auto-groups browser tabs based on domain patterns with exact suffix matching.

## Features

- **Domain-based grouping**: Groups tabs by exact domain suffix matching
- **Custom groups**: Create groups with title, domain patterns, and colors
- **Duplicate prevention**: Merges duplicate URLs instead of opening new tabs
- **Default grouping**: Ungrouped tabs go to "Tab" group automatically
- **Multiple patterns**: Add multiple domain patterns to single groups

## Installation

1. Open Chrome/Edge and go to `chrome://extensions/`
2. Enable "Developer mode"
3. Click "Load unpacked" and select this folder
4. The extension icon will appear in the toolbar

## Usage

1. Click the extension icon to open the popup
2. Create a new group:
   - Enter group title (e.g., "Social Media")
   - Add domain patterns separated by commas (e.g., "facebook.com, twitter.com")
   - Select a color
   - Click "Add Group"
3. New tabs matching the patterns will automatically group
4. Existing groups are shown in the popup

## Domain Matching

- Uses exact suffix matching: `facebook.com` matches `www.facebook.com` and `m.facebook.com`
- No prefix matching: `book.com` won't match `facebook.com`
- Multiple patterns per group supported

## Files

- `manifest.json`: Extension configuration
- `background.js`: Tab management logic
- `popup.html/js`: User interface
- `icon*.svg`: Extension icons (convert to PNG for production)

## Production Notes

- Convert SVG icons to PNG format
- Test thoroughly across different websites
- Consider adding group deletion functionality
- Add error handling for edge cases
