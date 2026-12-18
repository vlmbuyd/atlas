// 윈도우에서 릴리스로 만들 때 콘솔 창이 뜨지 않게 합니다.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    atlas_lib::run()
}
